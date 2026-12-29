// Gateway plus storage: forwards /auth and /rest to the real servers, and checks files against the real database policies.
import http from 'node:http'
import crypto from 'node:crypto'
import fs from 'node:fs'
import pg from 'pg'
const db = new pg.Pool({ host: '127.0.0.1', port: 5544, user: 'authenticator', database: 'postgres', max: 8 }),
  DIR = '/tmp/shim-files',
  SECRET = process.env.SECRET
fs.rmSync(DIR, { recursive: true, force: true })
fs.mkdirSync(DIR, { recursive: true })
const mac = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url'),
  file = n => DIR + '/' + crypto.createHash('sha1').update(n).digest('hex')
const who = r => {
  const t = (r.headers.authorization ?? '').slice(7),
    [h, p, s] = t.split('.')
  if (!s || mac(h + '.' + p) !== s) return null
  const c = JSON.parse(Buffer.from(p, 'base64url'))
  return c.exp * 1000 > Date.now() ? c : null
}
const as = async (c, q, v) => {
  const k = await db.connect()
  try {
    await k.query('begin')
    await k.query(`set local role ${c ? 'authenticated' : 'anon'}`)
    await k.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(c ?? {})])
    const r = await k.query(q, v)
    await k.query('commit')
    return r
  } catch (e) {
    await k.query('rollback')
    throw e
  } finally {
    k.release()
  }
}
const body = r =>
  new Promise(ok => {
    const p = []
    r.on('data', d => p.push(d))
    r.on('end', () => ok(Buffer.concat(p)))
  })
const H = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
  'access-control-expose-headers': '*',
}
http
  .createServer(async (q, s) => {
    const u = new URL(q.url, 'http://x'),
      out = (c, j) => {
        s.writeHead(c, { ...H, 'content-type': 'application/json' })
        s.end(JSON.stringify(j))
      }
    if (q.method === 'OPTIONS') {
      s.writeHead(204, H)
      return s.end()
    }
    const fwd = u.pathname.startsWith('/auth/v1') ? [9999, 8] : u.pathname.startsWith('/rest/v1') ? [3001, 8] : null
    if (fwd) {
      const h = { ...q.headers, host: '127.0.0.1' }
      if (h.authorization === 'Bearer anon') delete h.authorization
      const p = http.request(
        { host: '127.0.0.1', port: fwd[0], path: q.url.slice(fwd[1]) || '/', method: q.method, headers: h },
        r => {
          const rh = { ...r.headers }
          for (const k in rh) if (k.startsWith('access-control')) delete rh[k]
          s.writeHead(r.statusCode, { ...rh, ...H })
          r.pipe(s)
        },
      )
      p.on('error', e => out(502, { message: e.message }))
      return q.pipe(p)
    }
    try {
      const p = decodeURIComponent(u.pathname.replace('/storage/v1/object/', '')),
        c = who(q)
      let m
      if (q.method === 'POST' && p === 'sign/scenes') {
        const { expiresIn, paths } = JSON.parse(await body(q)),
          r = await as(c, 'select name from storage.objects where bucket_id=$1 and name = any($2)', ['scenes', paths]),
          ok = new Set(r.rows.map(x => x.name))
        return out(
          200,
          paths.map(n => {
            const t = Date.now() + expiresIn * 1000
            return ok.has(n)
              ? { path: n, error: null, signedURL: `/object/sign/scenes/${n}?token=${t}.${mac(n + t)}` }
              : { path: n, error: 'Either the object does not exist or you do not have access to it', signedURL: null }
          }),
        )
      }
      if (q.method === 'GET' && (m = p.match(/^sign\/scenes\/(.+)$/))) {
        const [t, g] = (u.searchParams.get('token') ?? '').split('.')
        if (+t < Date.now() || g !== mac(m[1] + t)) return out(400, { message: 'bad token' })
        const d = fs.readFileSync(file(m[1])),
          mime = fs.readFileSync(file(m[1]) + '.t', 'utf8'),
          r = /bytes=(\d+)-(\d*)/.exec(q.headers.range ?? '')
        if (r) {
          const a = +r[1],
            b = r[2] ? +r[2] : d.length - 1
          s.writeHead(206, {
            ...H,
            'content-type': mime,
            'accept-ranges': 'bytes',
            'content-range': `bytes ${a}-${b}/${d.length}`,
            'content-length': b - a + 1,
          })
          return s.end(d.subarray(a, b + 1))
        }
        s.writeHead(200, { ...H, 'content-type': mime, 'accept-ranges': 'bytes', 'content-length': d.length })
        return s.end(d)
      }
      if (q.method === 'POST' && (m = p.match(/^scenes\/(.+)$/))) {
        const raw = await body(q),
          ct = q.headers['content-type'] ?? ''
        let d = raw,
          mime = ct
        if (ct.startsWith('multipart')) {
          const fd = await new Response(raw, { headers: { 'content-type': ct } }).formData(),
            f = [...fd.values()].find(x => x instanceof Blob)
          d = Buffer.from(await f.arrayBuffer())
          mime = f.type
        }
        if (d.length > 8388608) return out(413, { message: 'too large' })
        if (!['video/mp4', 'video/webm'].includes(mime.split(';')[0])) return out(415, { message: 'mime' })
        await as(c, 'insert into storage.objects (bucket_id,name,mime) values ($1,$2,$3)', ['scenes', m[1], mime])
        fs.writeFileSync(file(m[1]), d)
        fs.writeFileSync(file(m[1]) + '.t', mime)
        return out(200, { Key: 'scenes/' + m[1] })
      }
      if (q.method === 'DELETE' && p === 'scenes') {
        const { prefixes } = JSON.parse(await body(q)),
          r = await as(c, 'delete from storage.objects where bucket_id=$1 and name = any($2) returning name', [
            'scenes',
            prefixes,
          ])
        r.rows.forEach(x => fs.rmSync(file(x.name), { force: true }))
        return out(200, r.rows)
      }
      out(404, { message: 'nope' })
    } catch (e) {
      out(403, { message: e.message })
    }
  })
  .listen(54321, '127.0.0.1')
