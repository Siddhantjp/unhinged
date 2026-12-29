import { useEffect, useState } from 'react'
import { Q, hue, type Face, type Gender, type Mine } from './model'
import { removeFiles, rpc, say } from './api'
import { refresh, savedCode, signOut, useStore } from './store'
import { Clip, type Toast } from './Feed'
import { Want } from './Onboarding'
import { Legal } from './Legal'
import { Icon, Sheet, Sign } from './ui'
const STATUS = {
  pending: 'Being checked',
  held: 'Hidden after a report',
  rejected: "Didn't follow the rules",
  live: '',
}
function Watch({ m, me, toast, onClose }: { m: Mine; me: string; toast: Toast; onClose: () => void }) {
  const [side, setSide] = useState<Face>(m.face),
    [muted, setMuted] = useState(false),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [])
  const act = async (f: () => Promise<unknown>, t: string, end?: boolean) => {
      setBusy(true)
      try {
        await f()
        await refresh()
        toast(t)
        if (end) onClose()
      } catch (e) {
        toast(say(e))
      } finally {
        setBusy(false)
      }
    },
    base = `${me}/${m.id}/`
  return (
    <div className="watch" data-c={hue(m.q)} role="dialog" aria-modal="true" aria-label="Your scene">
      <Clip
        key={side}
        path={base + (side === 'reveal' ? 'blur' : 'clear')}
        on
        muted={muted}
        blocked={() => setMuted(true)}
        tap
      />
      <button className="icon back" autoFocus onClick={onClose} aria-label="Close">
        <Icon n="close" />
      </button>
      <button
        className={'snd' + (muted ? ' off' : '')}
        onClick={() => setMuted(!muted)}
        aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
      >
        <Icon n={muted ? 'mute' : 'sound'} />
        {muted && 'Sound on'}
      </button>
      <div className="under">
        <Sign small>{Q[m.q].text}</Sign>
        <div className="seg" role="group" aria-label="Preview">
          {(['show', 'reveal'] as Face[]).map(f => (
            <button
              key={f}
              aria-pressed={side === f}
              disabled={f === 'reveal' && !m.has_blur}
              onClick={() => setSide(f)}
            >
              {f === 'show' ? 'Clear' : 'Blurred'}
            </button>
          ))}
        </div>
        <p className="hint">
          {m.status === 'live' ? (
            <>
              Others see the {m.face === 'show' ? 'clear' : 'blurred'} one{m.face === 'reveal' && ' until you match'}.
            </>
          ) : m.status === 'pending' ? (
            "A reviewer is checking this. It'll go up once they've approved it."
          ) : (
            STATUS[m.status] + '. Nobody else can see it.'
          )}
        </p>
        <div className="two">
          <button
            className="plainbtn"
            disabled={busy || !m.has_blur}
            onClick={() => {
              const f = m.face === 'show' ? ('reveal' as const) : ('show' as const)
              act(
                () => rpc('set_face', { p_id: m.id, p_face: f }),
                f === 'reveal'
                  ? 'Blurred from now on. People who already saw it may remember.'
                  : 'Everyone can see your face in this scene.',
              )
              setSide(f)
            }}
          >
            {m.face === 'show' ? 'Hide my face' : 'Show my face'}
          </button>
          <button
            className="plainbtn bad"
            disabled={busy}
            onClick={() =>
              act(
                async () => {
                  await removeFiles([base + 'clear', base + 'blur'])
                  await rpc('delete_scene', { p_id: m.id })
                },
                'Scene deleted.',
                true,
              )
            }
          >
            Delete scene
          </button>
        </div>
      </div>
    </div>
  )
}
export function You({ toast, record, desk }: { toast: Toast; record: () => void; desk: () => void }) {
  const st = useStore(),
    s = st.s!,
    me = s.me,
    [sheet, setSheet] = useState<'' | 'delete' | 'legal' | 'want' | 'code' | 'out'>(''),
    [watch, setWatch] = useState(''),
    [want, setWant] = useState<Gender[]>(me.want),
    [busy, setBusy] = useState(false),
    [paused, setPaused] = useState(me.paused),
    w = s.mine.find(m => m.id === watch)
  const wipe = async () => {
    setBusy(true)
    try {
      await removeFiles(s.mine.flatMap(m => [`${me.id}/${m.id}/clear`, `${me.id}/${m.id}/blur`]))
      await rpc('delete_me')
      await signOut()
    } catch (e) {
      toast(say(e))
      setBusy(false)
    }
  }
  return (
    <div className="scroll">
      <h1>
        {me.name}, {me.age}
      </h1>
      <p className="hint">{me.city}</p>
      {st.code && (
        <section className="note">
          <h2>Save your chat recovery code</h2>
          <p>Your chats are encrypted. If you change phones, this code is the only way to open them again.</p>
          <button className="go" onClick={() => setSheet('code')}>
            Show my code
          </button>
        </section>
      )}
      <div className="grid">
        {s.mine.map(m => (
          <button
            key={m.id}
            className="tile"
            data-c={hue(m.q)}
            onClick={() => setWatch(m.id)}
            aria-label={`Watch your scene: ${Q[m.q].text}`}
          >
            <Clip path={`${me.id}/${m.id}/${m.face === 'reveal' ? 'blur' : 'clear'}`} on={!watch} muted />
            {STATUS[m.status] && <span className="flag">{STATUS[m.status]}</span>}
            <span className="cap">{Q[m.q].text}</span>
          </button>
        ))}
        <button className="tile add" onClick={record}>
          <Icon n="plus" size={30} />
          Make a scene
        </button>
      </div>
      <h2>Account</h2>
      <div className="menu">
        {s.admin && <button onClick={desk}>Review desk</button>}
        <button
          onClick={() => {
            setWant(me.want)
            setSheet('want')
          }}
        >
          Who I see
        </button>
        <label className="tick">
          <input
            id="pause"
            type="checkbox"
            checked={paused}
            onChange={async e => {
              const p = e.target.checked
              setPaused(p)
              try {
                await rpc('set_paused', { p })
                await refresh()
                toast(p ? 'Paused. Nobody new will see you.' : "You're visible again.")
              } catch (x) {
                setPaused(!p)
                toast(say(x))
              }
            }}
          />
          Pause my profile
        </label>
        <button onClick={() => setSheet('legal')}>Rules and privacy</button>
        <button onClick={() => (st.code ? setSheet('out') : signOut())}>Log out</button>
        <button className="bad" onClick={() => setSheet('delete')}>
          Delete my account
        </button>
      </div>
      {w && <Watch m={w} me={me.id} toast={toast} onClose={() => setWatch('')} />}
      {sheet === 'legal' && <Legal onClose={() => setSheet('')} />}
      {sheet === 'want' && (
        <Sheet title="Who I see" onClose={() => setSheet('')}>
          <Want want={want} setWant={setWant} />
          <p className="hint">You only see people who also want to see you.</p>
          <footer>
            <button
              className="go"
              disabled={!want.length}
              onClick={async () => {
                try {
                  await rpc('set_want', { p_want: want })
                  await refresh()
                  toast('Saved.')
                  setSheet('')
                } catch (e) {
                  toast(say(e))
                }
              }}
            >
              Save
            </button>
          </footer>
        </Sheet>
      )}
      {sheet === 'code' && (
        <Sheet title="Your recovery code" onClose={() => setSheet('')}>
          <p className="num">{st.code}</p>
          <p>Write it down or keep it in a password manager. We can't show it again or look it up for you.</p>
          <footer>
            <button
              className="plainbtn"
              onClick={() =>
                navigator.clipboard?.writeText(st.code ?? '').then(
                  () => toast('Copied.'),
                  () => toast('Select the code to copy it.'),
                )
              }
            >
              Copy
            </button>
            <button
              className="go"
              onClick={async () => {
                await savedCode()
                setSheet('')
              }}
            >
              I've saved it
            </button>
          </footer>
        </Sheet>
      )}
      {sheet === 'out' && (
        <Sheet title="Log out without your code?" onClose={() => setSheet('')}>
          <p>You haven't saved your recovery code. Without it, your chats won't open on another phone.</p>
          <footer>
            <button className="plainbtn" onClick={signOut}>
              Log out
            </button>
            <button className="go" onClick={() => setSheet('code')}>
              Show my code
            </button>
          </footer>
        </Sheet>
      )}
      {sheet === 'delete' && (
        <Sheet title="Delete your account?" onClose={() => setSheet('')}>
          <p>This removes your profile, scenes, replies and chats for good. You can't undo it.</p>
          <footer>
            <button className="plainbtn" onClick={() => setSheet('')}>
              Keep it
            </button>
            <button className="go danger" disabled={busy} onClick={wipe}>
              {busy ? 'Deleting' : 'Delete account'}
            </button>
          </footer>
        </Sheet>
      )}
    </div>
  )
}
