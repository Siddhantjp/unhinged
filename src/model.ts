import raw from './questions.json'
export type Gender = 'woman' | 'man' | 'nonbinary'
export type Face = 'show' | 'reveal'
export type Question = { id: string; cat: string; text: string }
/** A scene as the server shows it to this viewer: `file` is already the right copy, clear or blurred. */
export type Scene = {
  id: string
  q: string
  face: Face
  owner: string
  name: string
  age: number
  city: string
  file: string
  sample?: boolean
}
export type Mine = {
  id: string
  q: string
  face: Face
  status: 'pending' | 'live' | 'held' | 'rejected'
  has_blur: boolean
}
export type Me = {
  id: string
  name: string
  age: number
  gender: Gender
  want: Gender[]
  city: string
  paused: boolean
  public_key: string | null
  key_backup: string | null
}
export type Cipher = { id: number; sender: string; iv: string; ct: string; at?: string }
export type Match = {
  id: string
  person: string
  name: string
  age: number
  city: string
  public_key: string | null
  opener: string
  opener_text: string
  scene: Scene | null
  last: Cipher | null
  at: string
}
export type Incoming = { id: string; text: string; my_q: string; scene: Scene }
export type Sent = { id: string; text: string; scene: Scene }
export type Server = {
  me: Me
  admin: boolean
  mine: Mine[]
  seen: number
  daily: number
  replies_left: number
  incoming: Incoming[]
  sent: Sent[]
  matches: Match[]
}
export const questions = raw as Question[]
export const Q = Object.fromEntries(questions.map(q => [q.id, q]))
export const cats = [...new Set(questions.map(q => q.cat))]
export const hue = (q: string) => (Q[q]?.cat ?? 'Flirt').split(' ')[0].toLowerCase()
export const GENDERS: [Gender, string, string][] = [
  ['woman', 'Woman', 'Women'],
  ['man', 'Man', 'Men'],
  ['nonbinary', 'Non-binary', 'Non-binary people'],
]
/** Three questions for today, the same for everyone, each of a different kind. */
export function dailyQuestions(): Question[] {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
  let h = 0
  for (const c of day) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const a = [...questions],
    out: Question[] = []
  while (out.length < 3) {
    h = (h * 1103515245 + 12345) >>> 0
    const q = a.splice((h >>> 8) % a.length, 1)[0]
    if (!out.some(o => o.cat === q.cat)) out.push(q)
  }
  return out
}
