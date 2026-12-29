// Tries to break the rules by talking to the server directly, the way a tampered app would.
import { createClient } from '@supabase/supabase-js'
import pg from 'pg'
const U = 'http://127.0.0.1:54321',
  db = new pg.Pool({ host: '127.0.0.1', port: 5544, user: 'postgres', database: 'postgres' }),
  sql = (q, v) => db.query(q, v).then(r => r.rows)
let pass = 0,
  fail = 0
const ok = (n, c, x) => {
  c ? pass++ : (fail++, console.log('FAIL', n, x ?? ''))
}
const run = Date.now()
let n = 0
const user = async (name, gender = 'man', want = ['woman'], dob = '2000-01-01', join = true) => {
  const c = createClient(U, 'anon', { auth: { persistSession: false } })
  const { data, error } = await c.auth.signUp({
    email: `${name}${run}${n++}@test.dev`.toLowerCase(),
    password: 'correct-horse-9',
  })
  if (error) throw error
  const o = {
    c,
    id: data.user.id,
    rpc: async (f, a) => {
      const r = await c.rpc(f, a)
      return r.error ? { err: r.error.message } : { ok: r.data }
    },
  }
  if (join) {
    const j = await o.rpc('join_app', {
      p_name: name,
      p_dob: dob,
      p_gender: gender,
      p_want: want,
      p_city: 'Pune',
      p_invite: 'pilot',
    })
    if (j.ok !== 'ok') throw new Error('join ' + JSON.stringify(j))
  }
  return o
}
const vid = new Blob([new Uint8Array(500)], { type: 'video/mp4' })
const scene = async (o, face = 'show', q = 'ick', live = true, blur = true) => {
  const { ok: id, err } = await o.rpc('new_scene', { p_q: q, p_face: face })
  if (err) return { err }
  for (const f of blur ? ['clear', 'blur'] : ['clear']) {
    const r = await o.c.storage.from('scenes').upload(`${o.id}/${id}/${f}`, vid, { contentType: 'video/mp4' })
    if (r.error) throw r.error
  }
  const r = await o.rpc('finish_scene', { p_id: id })
  if (live) await sql(`update scenes set status='live' where id=$1`, [id])
  return { id, st: r.ok, err: r.err }
}
const sees = async (o, p) => {
  const r = await o.c.storage.from('scenes').createSignedUrls([p], 60)
  return !!r.data?.[0]?.signedUrl
}
const isErr = (r, m) => r.err?.includes(m)

const anon = createClient(U, 'anon', { auth: { persistSession: false } })
for (const t of ['profiles', 'messages', 'scenes', 'invites', 'reports', 'admins', 'replies', 'settings']) {
  const r = await anon.from(t).select('*')
  ok('anon cannot read ' + t, r.error || !r.data?.length)
}
ok('anon cannot call functions', (await anon.rpc('my_state')).error)
// joining
const kid = await user('Kid', 'man', ['woman'], '', false)
const J = (dob, inv = 'PILOT', more = {}) => ({
  p_name: 'Kid',
  p_dob: dob,
  p_gender: 'man',
  p_want: ['woman'],
  p_city: 'Pune',
  p_invite: inv,
  ...more,
})
const d = new Date(Date.now() + 19800000),
  iso = (y, days = 0) => {
    const x = new Date(Date.UTC(d.getUTCFullYear() - y, d.getUTCMonth(), d.getUTCDate() + days))
    return x.toISOString().slice(0, 10)
  }
ok('17 today, 18 tomorrow is refused', (await kid.rpc('join_app', J(iso(18, 1)))).ok === 'under_age')
ok('refused stays refused after changing the date', (await kid.rpc('join_app', J('1990-01-01'))).ok === 'under_age')
const e18 = await user('E', 'man', ['woman'], '', false)
ok('wrong invite', (await e18.rpc('join_app', J('2000-01-01', 'NOPE'))).ok === 'bad_invite')
ok('bad gender', (await e18.rpc('join_app', J('2000-01-01', 'PILOT', { p_gender: 'x' }))).err)
ok('no name', (await e18.rpc('join_app', J('2000-01-01', 'PILOT', { p_name: '  ' }))).err)
ok('future date', isErr(await e18.rpc('join_app', J('2999-01-01')), 'bad_dob'))
ok('18 today joins', (await e18.rpc('join_app', J(iso(18)))).ok === 'ok')
await sql(`insert into invites values ('ONE',1,'')`)
const r2 = await Promise.all(
  [0, 1, 2, 3].map(async i =>
    (await user('R' + i, 'man', ['woman'], '', false)).rpc('join_app', J('2000-01-01', 'one')),
  ),
)
ok('single-use invite admits one of four at once', r2.filter(x => x.ok === 'ok').length === 1, r2)
// people
const a = await user('Asha', 'woman', ['man']),
  b = await user('Bilal'),
  c = await user('Chirag'),
  dv = await user('Divya', 'woman', ['woman'])
ok('no feed before a scene', isErr(await b.rpc('feed', {}), 'need_scene'))
ok('new scene waits for review', (await scene(b, 'show', 'ick', false)).st === 'pending')
ok('can browse while in review', (await b.rpc('feed', {})).ok)
const as = await scene(a, 'reveal')
await scene(c)
await scene(dv)
await sql(`update profiles set banned=false`)
let f = (await b.rpc('feed', {})).ok
ok(
  'feed shows Asha',
  f.some(x => x.id === as.id),
)
ok('mutual preference: Divya hidden from Bilal', !f.some(x => x.owner === dv.id))
ok('feed gives blurred path', f.find(x => x.id === as.id).file.endsWith('/blur'))
ok('no birth date in feed', !JSON.stringify(f).match(/dob|2000-01/))
const A = `${a.id}/${as.id}`
ok('Bilal sees the blurred file', await sees(b, A + '/blur'))
ok('Bilal cannot open the clear file', !(await sees(b, A + '/clear')))
ok('Chirag, not dealt her, sees nothing', !(await sees(c, A + '/blur')))
ok('anon sees nothing', !(await sees({ c: anon }, A + '/blur')))
ok('owner sees her own', await sees(a, A + '/clear'))
ok(
  'cannot upload into her folder',
  (await b.c.storage.from('scenes').upload(`${a.id}/${as.id}/x`, vid, { contentType: 'video/mp4' })).error,
)
ok(
  'cannot swap a published video',
  (await a.c.storage.from('scenes').upload(`${A}/clear`, vid, { contentType: 'video/mp4', upsert: true })).error,
)
ok(
  'cannot upload a page as a video',
  (await a.c.storage.from('scenes').upload(`${A}/clear`, new Blob(['<html>'], { type: 'text/html' }))).error,
)
await b.c.storage.from('scenes').remove([A + '/clear'])
ok('cannot delete her video', (await sql(`select 1 from storage.objects where name=$1`, [A + '/clear'])).length === 1)
{
  const { ok: id } = await c.rpc('new_scene', { p_q: 'food', p_face: 'reveal' })
  await c.c.storage.from('scenes').upload(`${c.id}/${id}/clear`, vid, { contentType: 'video/mp4' })
  ok('reveal scene without a blurred copy is refused', isErr(await c.rpc('finish_scene', { p_id: id }), 'no_video'))
  ok("cannot finish someone else's", (await b.rpc('finish_scene', { p_id: id })).err)
}
{
  const s = await scene(c, 'show', 'hill', true, false)
  ok('cannot switch to hidden without a blurred copy', (await c.rpc('set_face', { p_id: s.id, p_face: 'reveal' })).err)
}
// replies
ok(
  'reply waits until own scene is approved',
  isErr(await b.rpc('send_reply', { p_scene: as.id, p_text: 'hello there', p_sec: 2 }), 'scene_in_review'),
)
await sql(`update scenes set status='live' where owner=$1`, [b.id])
for (const t of ['call 98765 43210', 'www.x.com', 'me@x.co', 'insta @bilal_99', ''])
  ok('reply refused: ' + t, (await b.rpc('send_reply', { p_scene: as.id, p_text: t, p_sec: 1 })).err)
ok(
  'cannot reply to a scene not dealt',
  isErr(await a.rpc('send_reply', { p_scene: as.id, p_text: 'x', p_sec: 1 }), 'not_allowed'),
)
ok('reply sent', !(await b.rpc('send_reply', { p_scene: as.id, p_text: 'I have 24 questions', p_sec: 3 })).err)
ok('no second reply', isErr(await b.rpc('send_reply', { p_scene: as.id, p_text: 'again', p_sec: 3 }), 'already'))
await sql(`update scenes set face='reveal' where owner=$1`, [b.id])
const st = (await a.rpc('my_state')).ok,
  inc = st.incoming[0]
ok('Asha sees the reply', inc?.text === 'I have 24 questions')
ok('and his face before deciding', inc.scene.file.endsWith('/clear') && (await sees(a, inc.scene.file)))
ok('he still cannot see hers', !(await sees(b, A + '/clear')))
ok('sender cannot accept his own reply', (await b.rpc('answer_reply', { p_id: inc.id, p_accept: true })).err)
ok('a stranger cannot accept it', (await c.rpc('answer_reply', { p_id: inc.id, p_accept: true })).err)
const { ok: mid } = await a.rpc('answer_reply', { p_id: inc.id, p_accept: true })
ok('match made', !!mid)
ok('face opens on match', await sees(b, A + '/clear'))
ok('matched people leave the feed', !(await b.rpc('feed', { p_new: true })).ok.some(x => x.owner === a.id))
// chat
ok('member can send', (await a.rpc('send_message', { p_match: mid, p_iv: 'x'.repeat(16), p_ct: 'y'.repeat(20) })).ok)
ok('stranger cannot read', isErr(await c.rpc('get_messages', { p_match: mid }), 'not_allowed'))
ok(
  'stranger cannot send',
  isErr(await c.rpc('send_message', { p_match: mid, p_iv: 'x'.repeat(16), p_ct: 'y'.repeat(20) }), 'not_allowed'),
)
ok(
  'oversized message refused',
  (await a.rpc('send_message', { p_match: mid, p_iv: 'x'.repeat(16), p_ct: 'y'.repeat(9000) })).err,
)
ok('direct table read refused', !(await b.c.from('messages').select('*')).data?.length)
ok('direct table write refused', (await b.c.from('profiles').update({ banned: false }).eq('id', b.id)).error)
ok('cannot make self admin', (await b.c.from('admins').insert({ user_id: b.id })).error)
ok('private helpers are not callable', (await b.c.schema('private').rpc('is_admin')).error)
// daily limits
const w = []
for (let i = 0; i < 27; i++) {
  const x = await user('W' + i, 'woman', ['man'])
  const s = await scene(x, i % 3 ? 'show' : 'reveal', ['ick', 'food', 'hill'][i % 3])
  w.push({ ...x, s: s.id })
}
const e = await user('Eshan')
await scene(e)
f = (await e.rpc('feed', {})).ok
ok('20 dealt', f.length === 20, f.length)
ok('20 different people', new Set(f.map(x => x.owner)).size === 20)
ok(
  'some hidden faces reserved',
  f.filter(x => x.face === 'reveal').length >= 4,
  f.filter(x => x.face === 'reveal').length,
)
const both = await Promise.all([e.rpc('feed', { p_new: true }), e.rpc('feed', { p_new: true }), e.rpc('feed', {})])
ok(
  'three requests at once still give 20',
  (await sql('select count(*)::int c from lineup where viewer=$1', [e.id]))[0].c === 20,
)
let ff = (await e.rpc('feed', { p_filter: ['food'] })).ok
ok('filter works', ff.length && ff.every(x => x.q === 'food'))
f = (await e.rpc('feed', {})).ok
ok('clearing the filter tops back up', f.length === 20, f.length)
for (const x of f.slice(0, 12)) await e.rpc('mark_seen', { p_scene: x.id })
f = (await e.rpc('feed', { p_new: true })).ok
ok('8 left after 12', f.length === 8, f.length)
for (const x of f) await e.rpc('mark_seen', { p_scene: x.id })
ok(
  'none after 20, however it asks',
  (await e.rpc('feed', { p_new: true })).ok.length === 0 &&
    (await e.rpc('feed', { p_filter: ['ick'], p_new: true })).ok.length === 0,
)
const line = (await sql('select scene from lineup where viewer=$1', [e.id])).map(x => x.scene),
  rr = []
for (const s of line.slice(0, 7)) rr.push(await e.rpc('send_reply', { p_scene: s, p_text: 'Go on then', p_sec: 1 }))
ok('5 replies a day', rr.filter(x => !x.err).length === 5 && isErr(rr[6], 'no_replies_left'), rr)
// safety
const x1 = w.find(x => line.includes(x.s))
await x1.rpc('block_person', { p_id: e.id })
ok('blocked: files close', !(await sees(e, `${x1.id}/${x1.s}/blur`)))
ok('blocked: profile closes', (await e.rpc('person', { p_id: x1.id })).err)
const x2 = w.find(x => line.includes(x.s) && x.id !== x1.id)
await e.rpc('report', { p_person: x2.id, p_scene: x2.s, p_reason: 'nudity' })
ok(
  'urgent report hides the scene from everyone',
  (await sql('select status from scenes where id=$1', [x2.s]))[0].status === 'held',
)
const x3 = w.filter(x => line.includes(x.s))[3]
await e.rpc('report', { p_person: x3.id, p_scene: x3.s, p_reason: 'other' })
ok('ordinary report does not', (await sql('select status from scenes where id=$1', [x3.s]))[0].status === 'live')
const far = w.find(x => !line.includes(x.s))
ok(
  'cannot report someone never seen',
  (await e.rpc('report', { p_person: far.id, p_scene: far.s, p_reason: 'nudity' })).err,
)
ok('non-admin has no queue', isErr(await e.rpc('admin_queue'), 'not_allowed'))
ok('non-admin cannot approve', (await e.rpc('admin_scene', { p_id: x2.s, p_ok: true })).err)
const ad = await user('Admin')
await sql('insert into admins values ($1)', [ad.id])
const q = (await ad.rpc('admin_queue')).ok
ok(
  'admin sees the report',
  q.reports.some(r => r.scene === x2.s && r.urgent),
)
ok('admin can watch it', await sees(ad, `${x2.id}/${x2.s}/clear`))
const rep = q.reports.find(r => r.scene === x2.s)
await ad.rpc('admin_report', { p_id: rep.id, p_action: 'restore' })
ok('restored', (await sql('select status from scenes where id=$1', [x2.s]))[0].status === 'live')
await e.rpc('report', { p_person: x2.id, p_scene: x2.s, p_reason: 'harassment' })
const rep2 = (await ad.rpc('admin_queue')).ok.reports.find(r => r.scene === x2.s)
await ad.rpc('admin_report', { p_id: rep2.id, p_action: 'ban' })
ok(
  'banned person is locked out',
  isErr(await x2.rpc('feed', {}), 'banned') && (await x2.rpc('my_state')).ok.banned === true,
)
ok('banned files close', !(await sees(e, `${x2.id}/${x2.s}/blur`)))
await x3.rpc('set_paused', { p: true })
const g = await user('Gaurav')
await scene(g)
ok('paused person is not dealt', !(await g.rpc('feed', {})).ok.some(x => x.owner === x3.id))
await a.c.storage.from('scenes').remove([A + '/clear', A + '/blur'])
ok('account deletion', !(await a.rpc('delete_me')).err)
ok(
  'nothing of hers is left',
  (
    await sql(
      "select (select count(*) from profiles where id=$1)+(select count(*) from scenes where owner=$1)+(select count(*) from messages where sender=$1)+(select count(*) from matches where a=$1 or b=$1)+(select count(*) from auth.users where id=$1)+(select count(*) from storage.objects where name like $1||'/%') c",
      [a.id],
    ).catch(async () =>
      sql(
        `select (select count(*) from profiles where id='${a.id}')+(select count(*) from scenes where owner='${a.id}')+(select count(*) from messages where sender='${a.id}')+(select count(*) from matches where a='${a.id}' or b='${a.id}')+(select count(*) from auth.users where id='${a.id}')+(select count(*) from storage.objects where name like '${a.id}/%') c`,
      ),
    )
  )[0].c === '0',
)
ok("Bilal's chat with her is gone", (await b.rpc('my_state')).ok.matches.length === 0)
for (let i = 0; i < 5; i++) await scene(g)
ok('upload limit', isErr(await scene(g), 'too_many'))
console.log(`rules: ${pass} passed, ${fail} failed`)
await db.end()
process.exit(fail ? 1 : 0)
