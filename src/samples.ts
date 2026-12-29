import raw from './samples.json'
import { CONF } from './config'
import type { Gender, Scene } from './model'
/** Computer-made scenes that fill the feed while few people have posted. Always marked Sample, never repliable, never sent to the server. */
const all = raw as { n: string; q: string; g: Gender; text: string }[]
const day = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
type Log = { day: string; today: string[]; old: string[] }
const read = (): Log => {
  let l: Log = { day: day(), today: [], old: [] }
  try {
    l = { ...l, ...JSON.parse(localStorage.getItem('samples') ?? '{}') }
  } catch {
    /* start again */
  }
  return l.day === day() ? l : { day: day(), today: [], old: [...l.old, ...l.today].slice(-120) }
}
export const samplesToday = () => read().today.length
export function sampleSeen(id: string) {
  const l = read()
  if (l.today.includes(id)) return
  l.today.push(id)
  try {
    localStorage.setItem('samples', JSON.stringify(l))
  } catch {
    /* private window */
  }
}
export function samples(n: number, want: Gender[], filter: string[]): Scene[] {
  if (!CONF.samples || n <= 0) return []
  const l = read(),
    mix = all
      .filter(x => want.includes(x.g) && (!filter.length || filter.includes(x.q)) && !l.today.includes('sample' + x.n))
      .map(x => ({ x, r: Math.random() + (l.old.includes('sample' + x.n) ? 1 : 0) }))
      .sort((a, b) => a.r - b.r)
  return mix
    .slice(0, n)
    .map(({ x }) => ({
      id: 'sample' + x.n,
      q: x.q,
      face: 'show',
      owner: 'sample' + x.n,
      name: 'Sample scene',
      age: 0,
      city: '',
      file: `./samples/${x.n}.mp4`,
      sample: true,
    }))
}
