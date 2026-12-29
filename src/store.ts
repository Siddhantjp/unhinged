import { useSyncExternalStore } from 'react'
import { forgetUrls, rpc, sb, sign } from './api'
import { codeSaved, fresh, meet, pendingCode, recover, unlock } from './crypto'
import type { Scene, Server } from './model'
import { sampleSeen, samples, samplesToday } from './samples'
type Phase = 'loading' | 'offline' | 'out' | 'join' | 'refused' | 'banned' | 'in'
type State = {
  phase: Phase
  s: Server | null
  deck: Scene[]
  dealt: boolean
  filter: string[]
  locked: boolean
  code?: string
  changed: string[]
  admin: boolean
}
const blank: State = {
  phase: 'loading',
  s: null,
  deck: [],
  dealt: false,
  filter: [],
  locked: false,
  changed: [],
  admin: false,
}
let state = blank
const subs = new Set<() => void>()
export const get = () => state
export const set = (p: Partial<State>) => {
  state = { ...state, ...p }
  subs.forEach(f => f())
}
export const useStore = () =>
  useSyncExternalStore(f => {
    subs.add(f)
    return () => {
      subs.delete(f)
    }
  }, get)
const saveKey = (p: string, b: string) => rpc('set_key', { p_public: p, p_backup: b })

let opened = '',
  turn = 0
/** Reads everything about me from the server. */
export async function refresh() {
  const n = ++turn,
    { data } = await sb.auth.getSession()
  if (!data.session) {
    opened = ''
    return set({ ...blank, phase: 'out' })
  }
  let r: Partial<Server> & { refused?: boolean; banned?: boolean }
  try {
    r = await rpc('my_state')
  } catch (e) {
    if (/JWT|signed_out|expired/i.test(String(e))) {
      await sb.auth.signOut({ scope: 'local' })
      return refresh()
    }
    if (state.phase === 'loading') set({ phase: 'offline' })
    throw e
  }
  if (n !== turn) return
  if (r.banned) return set({ ...blank, phase: 'banned' })
  if (!r.me) return set({ ...blank, phase: r.refused ? 'refused' : 'join', admin: !!r.admin })
  const s = r as Server
  if (opened !== s.me.id) {
    opened = s.me.id
    const k = await unlock(s.me.id, s.me.public_key, saveKey)
    set({ locked: k === 'locked', code: pendingCode() })
  }
  const changed: string[] = []
  for (const m of s.matches) if (m.public_key && (await meet(m.person, m.public_key))) changed.push(m.person)
  set({
    phase: 'in',
    s,
    admin: s.admin,
    changed: changed.length ? [...new Set([...state.changed, ...changed])] : state.changed,
  })
}
export async function unlockWith(code: string) {
  const m = state.s!.me,
    ok = await recover(code, m.public_key!, m.key_backup!)
  if (ok) set({ locked: false })
  return ok
}
export async function startFresh() {
  await fresh(saveKey)
  set({ locked: false, code: pendingCode() })
  await refresh()
}
export async function savedCode() {
  await codeSaved()
  set({ code: undefined })
}
export async function deal(filter = state.filter, isNew = false) {
  const deck = await rpc<Scene[]>('feed', { p_filter: filter, p_new: isNew }),
    s = state.s!
  deck.push(...samples(s.daily - s.seen - deck.length - samplesToday(), s.me.want, filter))
  await sign(deck.map(d => d.file))
  set({ deck, filter, dealt: true })
}
export function seen(id: string) {
  if (id.startsWith('sample')) {
    sampleSeen(id)
    return set({})
  }
  rpc<number>('mark_seen', { p_scene: id })
    .then(n => state.s && set({ s: { ...state.s, seen: n } }))
    .catch(() => {
      /* the next refresh corrects it */
    })
}
export const dropPerson = (id: string) => set({ deck: state.deck.filter(d => d.owner !== id) })
export async function signOut() {
  await sb.auth.signOut({ scope: 'local' })
  forgetUrls()
  await refresh()
}
