import { useEffect, useState } from 'react'
import { Q } from './model'
import { rpc, say } from './api'
import { refresh } from './store'
import { Clip, type Toast } from './Feed'
import { Icon } from './ui'
type PS = { id: string; q: string; owner: string; name: string; age: number; at: string; file: string }
type PR = {
  id: number
  reason: string
  urgent: boolean
  at: string
  person: string | null
  name: string | null
  age: number | null
  evidence: { from: string; text: string }[] | null
  scene: string | null
  status: string | null
  q: string | null
  file: string | null
  times: number
}
const ago = (t: string) => {
  const m = Math.round((Date.now() - +new Date(t)) / 60e3)
  return m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`
}
/** Where a reviewer approves scenes and answers reports. */
export function Desk({ onBack, toast }: { onBack: () => void; toast: Toast }) {
  const [d, setD] = useState<{ scenes: PS[]; reports: PR[] } | null>(null),
    [busy, setBusy] = useState(false)
  const load = () =>
    rpc<{ scenes: PS[]; reports: PR[] }>('admin_queue')
      .then(setD)
      .catch(e => toast(say(e)))
  useEffect(() => {
    load()
    const i = setInterval(load, 20000)
    return () => clearInterval(i)
  }, [])
  const act = async (f: string, a: Record<string, unknown>, t: string) => {
    setBusy(true)
    try {
      await rpc(f, a)
      toast(t)
      await load()
      refresh().catch(() => {})
    } catch (e) {
      toast(say(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="scroll desk">
      <header className="bar">
        <button className="icon" onClick={onBack} aria-label="Back">
          <Icon n="back" />
        </button>
      </header>
      <h1>Review desk</h1>
      <h2>Reports{d && ` (${d.reports.length})`}</h2>
      {d && !d.reports.length && <p className="hint">No open reports.</p>}
      {d?.reports.map(r => (
        <article className="case" key={r.id}>
          {r.file && <Clip path={r.file} on={false} muted />}
          <div>
            <h3>
              {r.reason === 'underage' ? 'Looks under 18' : r.reason[0].toUpperCase() + r.reason.slice(1)}
              {r.urgent && <em>Act within 2 hours</em>}
            </h3>
            <p className="hint">
              {r.name ?? 'Deleted account'}
              {r.age && `, ${r.age}`}. {ago(r.at)}. Reported {r.times} {r.times === 1 ? 'time' : 'times'} in total.
              {r.status === 'held' && ' Scene hidden for now.'}
            </p>
            {r.q && <p>{Q[r.q].text}</p>}
            {r.evidence?.map((e, i) => (
              <p key={i} className="ev">
                <b>{e.from}</b> {e.text}
              </p>
            ))}
            <div className="acts3">
              <button
                className="plainbtn"
                disabled={busy}
                onClick={() => act('admin_report', { p_id: r.id, p_action: 'restore' }, 'Closed. No action taken.')}
              >
                Nothing wrong
              </button>
              {r.scene && (
                <button
                  className="plainbtn"
                  disabled={busy}
                  onClick={() => act('admin_report', { p_id: r.id, p_action: 'remove' }, 'Scene removed.')}
                >
                  Remove scene
                </button>
              )}
              {r.person && (
                <button
                  className="plainbtn bad"
                  disabled={busy}
                  onClick={() => act('admin_report', { p_id: r.id, p_action: 'ban' }, `${r.name} is banned.`)}
                >
                  Ban person
                </button>
              )}
            </div>
          </div>
        </article>
      ))}
      <h2>New scenes{d && ` (${d.scenes.length})`}</h2>
      {d && !d.scenes.length && <p className="hint">Nothing waiting.</p>}
      {d?.scenes.map(x => (
        <article className="case tall" key={x.id}>
          <Player path={x.file} />
          <div>
            <h3>
              {x.name}, {x.age}
            </h3>
            <p className="hint">{ago(x.at)}</p>
            <p>{Q[x.q].text}</p>
            <div className="acts3">
              <button
                className="go"
                disabled={busy}
                onClick={() => act('admin_scene', { p_id: x.id, p_ok: true }, "Approved. It's up.")}
              >
                Approve
              </button>
              <button
                className="plainbtn bad"
                disabled={busy}
                onClick={() => act('admin_scene', { p_id: x.id, p_ok: false }, 'Rejected.')}
              >
                Reject
              </button>
            </div>
          </div>
        </article>
      ))}
    </main>
  )
}
function Player({ path }: { path: string }) {
  const [on, setOn] = useState(false)
  return (
    <button className="thumb" onClick={() => setOn(!on)} aria-label={on ? 'Stop' : 'Watch with sound'}>
      <Clip path={path} on={on} muted={false} />
      {!on && <Icon n="play" size={40} />}
    </button>
  )
}
