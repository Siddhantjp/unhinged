// End-to-end encryption for chats. Each person has an ECDH P-256 key pair; the private half never leaves the device unencrypted.
// Messages use AES-256-GCM with a key derived from both people's keys and the chat's id. The server only ever sees ciphertext.
const te = new TextEncoder(),
  td = new TextDecoder(),
  sub = crypto.subtle
const b64 = (b: ArrayBuffer | Uint8Array) => {
  let s = ''
  for (const x of new Uint8Array(b as ArrayBuffer)) s += String.fromCharCode(x)
  return btoa(s)
}
const un64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const EC = { name: 'ECDH', namedCurve: 'P-256' }
type Own = { pub: string; priv: CryptoKey }
type Rec = { own: Own[]; code?: string; peers: Record<string, string[]> }
const open = () =>
  new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('unhinged-keys', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('k')
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  })
const rd = async (k: string) => {
  const d = await open()
  return new Promise<Rec | undefined>((ok, no) => {
    const r = d.transaction('k').objectStore('k').get(k)
    r.onsuccess = () => ok(r.result)
    r.onerror = () => no(r.error)
  })
}
const wr = async (k: string, v: Rec) => {
  const d = await open()
  return new Promise<void>((ok, no) => {
    const t = d.transaction('k', 'readwrite')
    t.objectStore('k').put(v, k)
    t.oncomplete = () => ok()
    t.onerror = () => no(t.error)
  })
}
let uid = '',
  rec: Rec = { own: [], peers: {} },
  cache = new Map<string, Promise<CryptoKey>>()

const ABC = 'ABCDEFGHJKMNPQRSTVWXYZ23456789' // no lookalikes
const newCode = () => {
  const out: string[] = []
  while (out.length < 20)
    for (const x of crypto.getRandomValues(new Uint8Array(32))) if (x < 240 && out.length < 20) out.push(ABC[x % 30])
  return out.join('').replace(/(.{5})(?=.)/g, '$1-')
}
const clean = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, '')
async function wrapKey(code: string, salt: Uint8Array) {
  const k = await sub.importKey('raw', te.encode(clean(code)), 'PBKDF2', false, ['deriveKey'])
  return sub.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: 250000 },
    k,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

/** 'ok', 'new' (a key was made and must be saved with `save`), or 'locked' (this account's key is on another device) */
export async function unlock(
  id: string,
  serverPub: string | null,
  save: (pub: string, backup: string) => Promise<unknown>,
): Promise<'ok' | 'locked'> {
  uid = id
  cache = new Map()
  rec = (await rd(id)) ?? { own: [], peers: {} }
  if (serverPub && rec.own[0]?.pub === serverPub) return 'ok'
  if (serverPub) return 'locked'
  await fresh(save)
  return 'ok'
}
/** Makes a new key pair. Older keys stay on this device so older messages still open here. */
export async function fresh(save: (pub: string, backup: string) => Promise<unknown>) {
  const p = (await sub.generateKey(EC, true, ['deriveBits'])) as CryptoKeyPair,
    pub = b64(await sub.exportKey('raw', p.publicKey)),
    raw = await sub.exportKey('pkcs8', p.privateKey)
  const code = newCode(),
    salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12))
  const box = await sub.encrypt({ name: 'AES-GCM', iv }, await wrapKey(code, salt), raw)
  const priv = await sub.importKey('pkcs8', raw, EC, false, ['deriveBits'])
  await wr(uid, { ...rec, own: [{ pub, priv }, ...rec.own], code })
  await save(pub, [b64(salt), b64(iv), b64(box)].join('.'))
  rec = { ...rec, own: [{ pub, priv }, ...rec.own], code }
  cache.clear()
}
export async function recover(code: string, pub: string, backup: string): Promise<boolean> {
  try {
    const [s, i, c] = backup.split('.').map(un64),
      raw = await sub.decrypt({ name: 'AES-GCM', iv: i }, await wrapKey(code, s), c)
    const priv = await sub.importKey('pkcs8', raw, EC, false, ['deriveBits'])
    rec = { ...rec, own: [{ pub, priv }, ...rec.own.filter(o => o.pub !== pub)] }
    await wr(uid, rec)
    cache.clear()
    return true
  } catch {
    return false
  }
}
export const pendingCode = () => rec.code
export async function codeSaved() {
  const { code: _, ...r } = rec
  rec = r
  await wr(uid, rec)
}

/** Remembers a person's key. True when it differs from the one this device knew before. */
export async function meet(person: string, pub: string): Promise<boolean> {
  const k = rec.peers[person] ?? []
  if (k[0] === pub) return false
  rec = { ...rec, peers: { ...rec.peers, [person]: [pub, ...k.filter(x => x !== pub)] } }
  await wr(uid, rec)
  return k.length > 0
}
function chatKey(own: Own, pub: string, match: string) {
  const id = own.pub + pub + match
  let k = cache.get(id)
  if (!k) {
    k = (async () => {
      const peer = await sub.importKey('raw', un64(pub), EC, false, []),
        bits = await sub.deriveBits({ name: 'ECDH', public: peer }, own.priv, 256),
        h = await sub.importKey('raw', bits, 'HKDF', false, ['deriveKey'])
      return sub.deriveKey(
        { name: 'HKDF', hash: 'SHA-256', salt: te.encode(match), info: te.encode('unhinged chat v1') },
        h,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
      )
    })()
    cache.set(id, k)
  }
  return k
}
const bound = (match: string, sender: string) => te.encode(match + '|' + sender)
export async function seal(match: string, person: string, text: string) {
  const pub = rec.peers[person]?.[0]
  if (!rec.own[0] || !pub) throw new Error('no key')
  const t = te.encode(text),
    padded = new Uint8Array(Math.ceil((t.length + 1) / 64) * 64)
  padded.set(t)
  padded[t.length] = 0x80 // hides the exact length
  const iv = crypto.getRandomValues(new Uint8Array(12))
  return {
    iv: b64(iv),
    ct: b64(
      await sub.encrypt(
        { name: 'AES-GCM', iv, additionalData: bound(match, uid) },
        await chatKey(rec.own[0], pub, match),
        padded,
      ),
    ),
  }
}
/** null when no key on this device can open it */
export async function unseal(
  match: string,
  person: string,
  m: { sender: string; iv: string; ct: string },
): Promise<string | null> {
  for (const o of rec.own)
    for (const pub of rec.peers[person] ?? [])
      try {
        const p = new Uint8Array(
          await sub.decrypt(
            { name: 'AES-GCM', iv: un64(m.iv), additionalData: bound(match, m.sender) },
            await chatKey(o, pub, match),
            un64(m.ct),
          ),
        )
        return td.decode(p.subarray(0, p.lastIndexOf(0x80)))
      } catch {
        /* try the next key */
      }
  return null
}
/** The same 30 digits on both phones, if nobody is in the middle. */
export async function safetyNumber(person: string) {
  const pub = rec.peers[person]?.[0]
  if (!rec.own[0] || !pub) return ''
  const h = new Uint8Array(await sub.digest('SHA-256', te.encode([rec.own[0].pub, pub].sort().join('|'))))
  return Array.from({ length: 6 }, (_, i) =>
    String((h[i * 4] * 16777216 + h[i * 4 + 1] * 65536 + h[i * 4 + 2] * 256 + h[i * 4 + 3]) % 100000).padStart(5, '0'),
  ).join(' ')
}
