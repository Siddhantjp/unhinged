import { useEffect, useRef, useState } from 'react'
import { MAX_REPLY } from './config'
import { Q, cats, hue, questions, type Scene } from './model'
import { rpc, say, useUrl } from './api'
import { samplesToday } from './samples'
import { deal, dropPerson, refresh, seen, useStore } from './store'
import { Icon, Sheet, Sign } from './ui'
export type Toast = (t: string) => void
export function Clip({
  path,
  on,
  muted,
  onTime,
  tap,
  blocked,
}: {
  path?: string | null
  on: boolean
  muted: boolean
  blocked?: () => void
  onTime?: (sec: number, part: number) => void
  tap?: boolean
}) {
  const src = useUrl(path),
    v = useRef<HTMLVideoElement>(null),
    [held, setHeld] = useState(false),
    [bad, setBad] = useState(false)
  useEffect(() => {
    const e = v.current
    if (!e) return
    if (!on || held) return e.pause()
    let live = true
    e.muted = muted
    e.play().catch(x => {
      if (live && x?.name === 'NotAllowedError') {
        e.muted = true
        blocked?.()
        e.play().catch(() => {})
      }
    })
    return () => {
      live = false
    }
  }, [on, held, src, muted])
  useEffect(() => {
    if (!on) {
      setHeld(false)
      if (v.current) v.current.currentTime = 0
    }
  }, [on])
  const video =
    src && !bad ? (
      <video
        ref={v}
        src={src}
        loop
        muted
        playsInline
        preload="auto"
        onError={() => setBad(true)}
        onTimeUpdate={e =>
          onTime?.(
            e.currentTarget.currentTime,
            e.currentTarget.currentTime / (isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 15),
          )
        }
      />
    ) : (
      <span className="gap">{(bad || src === null) && tap && "This scene can't be played."}</span>
    )
  return tap ? (
    <button className="clip" aria-label={held ? 'Play scene' : 'Pause scene'} onClick={() => setHeld(!held)}>
      {video}
      {held && (
        <span className="held">
          <Icon n="play" size={64} />
        </span>
      )}
    </button>
  ) : (
    video
  )
}
function Card({
  s,
  on,
  near,
  muted,
  setMuted,
  sent,
  onReply,
  onMore,
  onPerson,
  onAnswer,
  frozen,
}: {
  s: Scene
  on: boolean
  near: boolean
  muted: boolean
  setMuted: (b: boolean) => void
  sent: boolean
  onReply: (sec: number) => void
  onMore: () => void
  onPerson: () => void
  onAnswer: () => void
  frozen: boolean
}) {
  const bar = useRef<HTMLElement>(null),
    sec = useRef(0)
  return (
    <article
      className={'card' + (on ? ' on' : '')}
      data-id={s.id}
      data-c={hue(s.q)}
      aria-label={`${s.sample ? 'Sample' : `${s.name}, ${s.age}`}. ${Q[s.q].text}`}
    >
      {near && (
        <Clip
          path={s.file}
          on={on && !frozen}
          muted={muted}
          blocked={() => setMuted(true)}
          tap
          onTime={(t, part) => {
            sec.current = t
            if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, part)})`
          }}
        />
      )}
      <div className="foot">
        <Sign>{Q[s.q].text}</Sign>
        <div className="row">
          {s.sample ? (
            <div className="who">
              <strong>Sample</strong>
              <span>Computer-made, not a real person</span>
            </div>
          ) : (
            <button className="who" onClick={onPerson}>
              <strong>
                {s.name}, {s.age}
              </strong>
              <span>
                {s.city}
                {s.face === 'reveal' && <em>Reveals on match</em>}
              </span>
            </button>
          )}
          <button
            className={'snd' + (muted ? ' off' : '')}
            onClick={() => setMuted(!muted)}
            aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
          >
            <Icon n={muted ? 'mute' : 'sound'} />
            {muted && 'Sound on'}
          </button>
          {!s.sample && (
            <button className="icon" onClick={onMore} aria-label={`Report or block ${s.name}`}>
              <Icon n="more" />
            </button>
          )}
        </div>
        {s.sample ? (
          <button className="go" onClick={onAnswer}>
            Answer this one yourself
          </button>
        ) : (
          <button className="go" disabled={sent} onClick={() => onReply(sec.current)}>
            {sent ? 'Reply sent' : `Reply to ${s.name}`}
          </button>
        )}
      </div>
      <i className="prog">
        <i ref={bar} />
      </i>
    </article>
  )
}
export function Feed({ toast, answer }: { toast: Toast; answer: (q: string) => void }) {
  const st = useStore(),
    s = st.s!,
    list = st.deck,
    box = useRef<HTMLDivElement>(null),
    done = useRef(new Set<string>())
  const [at, setAt] = useState(''),
    [muted, setMuted] = useState(false),
    [reply, setReply] = useState<{ s: Scene; sec: number } | null>(null),
    [more, setMore] = useState<Scene | null>(null),
    [filter, setFilter] = useState(false),
    [who, setWho] = useState<Scene | null>(null),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState('')
  const ids = list.map(x => x.id).join(),
    count = Math.min(s.daily, s.seen + samplesToday()),
    full = count >= s.daily,
    open = !!(reply || more || filter || who)
  const load = async (f = st.filter, isNew = false) => {
    setBusy(true)
    setErr('')
    try {
      await deal(f, isNew)
      setAt('')
      box.current?.scrollTo({ top: 0 })
    } catch (e) {
      setErr(say(e))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    load()
  }, [])
  useEffect(() => {
    const b = box.current
    if (!b) return
    const io = new IntersectionObserver(
      es => es.forEach(e => e.isIntersecting && setAt((e.target as HTMLElement).dataset.id!)),
      { root: b, threshold: 0.6 },
    )
    b.querySelectorAll('[data-id]').forEach(e => io.observe(e))
    return () => io.disconnect()
  }, [ids, busy])
  useEffect(() => {
    if (!at || at === 'end' || done.current.has(at)) return
    const t = setTimeout(() => {
      done.current.add(at)
      seen(at)
    }, 700)
    return () => clearTimeout(t)
  }, [at])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (open || !['ArrowDown', 'ArrowUp'].includes(e.key)) return
      e.preventDefault()
      box.current?.scrollBy({ top: (e.key === 'ArrowDown' ? 1 : -1) * box.current.clientHeight, behavior: 'smooth' })
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [open])
  const i = list.findIndex(x => x.id === at)
  const onReply = (x: Scene, sec: number) => {
    if (!s.mine.some(m => m.status === 'live')) return toast('You can reply once your own scene is up.')
    if (!s.replies_left) return toast("That's all your replies for today.")
    setReply({ s: x, sec })
  }
  return (
    <>
      <div className="top">
        <span className="count" aria-label={`${count} of ${s.daily} scenes watched today`}>
          {count} of {s.daily}
        </span>
        <button className={st.filter.length ? 'lit' : ''} onClick={() => setFilter(true)}>
          <Icon n="filter" size={20} />
          {st.filter.length ? `${st.filter.length} question${st.filter.length > 1 ? 's' : ''}` : 'Questions'}
        </button>
        <button
          disabled={full || busy}
          onClick={() => load(st.filter, true).then(() => toast('Shuffled.'))}
          aria-label="Shuffle"
        >
          <Icon n="shuffle" size={21} />
        </button>
      </div>
      <div className="feed" ref={box} tabIndex={0} aria-label="Today's scenes" aria-busy={busy}>
        {list.map((x, n) => (
          <Card
            key={x.id}
            s={x}
            on={x.id === at}
            near={i < 0 ? n < 2 : Math.abs(n - i) < 2}
            muted={muted}
            setMuted={setMuted}
            sent={s.sent.some(r => r.scene.owner === x.owner)}
            frozen={open}
            onReply={sec => onReply(x, sec)}
            onMore={() => setMore(x)}
            onPerson={() => setWho(x)}
            onAnswer={() => answer(x.q)}
          />
        ))}
        <section className="card end" data-id="end">
          {!st.dealt && !err ? (
            <h2>Finding your people</h2>
          ) : err ? (
            <>
              <h2>That didn't load.</h2>
              <p>{err}</p>
              <button className="go" onClick={() => load()}>
                Try again
              </button>
            </>
          ) : full ? (
            <>
              <h2>That's your {s.daily}.</h2>
              <p>No more scenes until tomorrow. Go and say something to someone.</p>
            </>
          ) : st.filter.length ? (
            <>
              <h2>No more of these.</h2>
              <p>Nobody else has answered the questions you picked yet.</p>
              <button className="go" onClick={() => load([])}>
                Show every question
              </button>
            </>
          ) : (
            <>
              <h2>You've seen everyone.</h2>
              <p>New scenes appear here as people post them. Invite someone with a story.</p>
              <button className="go" disabled={busy} onClick={() => load()}>
                Check again
              </button>
            </>
          )}
        </section>
      </div>
      {filter && (
        <FilterSheet
          now={st.filter}
          onClose={() => setFilter(false)}
          apply={f => {
            setFilter(false)
            load(f)
          }}
        />
      )}
      {reply && <ReplySheet {...reply} onClose={() => setReply(null)} toast={toast} />}
      {more && (
        <ReportSheet person={more.owner} name={more.name} scene={more.id} onClose={() => setMore(null)} toast={toast} />
      )}
      {who && <PersonSheet p={who} onClose={() => setWho(null)} />}
    </>
  )
}
function FilterSheet({ now, apply, onClose }: { now: string[]; apply: (f: string[]) => void; onClose: () => void }) {
  const [f, setF] = useState(now)
  return (
    <Sheet title="Which questions?" onClose={onClose}>
      <div className="pick">
        {cats.map(c => {
          const q = questions.filter(x => x.cat === c),
            all = q.every(x => f.includes(x.id))
          return (
            <section key={c} data-c={hue(q[0].id)}>
              <h3>
                {c}
                <button
                  className="link"
                  onClick={() =>
                    setF(all ? f.filter(x => !q.some(y => y.id === x)) : [...new Set([...f, ...q.map(x => x.id)])])
                  }
                >
                  {all ? 'Clear' : 'Pick all'}
                </button>
              </h3>
              {q.map(x => (
                <label key={x.id} className="tick">
                  <input
                    type="checkbox"
                    checked={f.includes(x.id)}
                    onChange={() => setF(f.includes(x.id) ? f.filter(y => y !== x.id) : [...f, x.id])}
                  />
                  {x.text}
                </label>
              ))}
            </section>
          )
        })}
      </div>
      <footer>
        <button className="plainbtn" disabled={!f.length} onClick={() => setF([])}>
          Clear all
        </button>
        <button className="go" onClick={() => apply(f)}>
          {f.length ? `Show ${f.length} question${f.length > 1 ? 's' : ''}` : 'Show everything'}
        </button>
      </footer>
    </Sheet>
  )
}
const OPENERS = [
  'Counterpoint:',
  'I have follow-up questions.',
  'This explains so much.',
  'My mum would love you, because',
]
function ReplySheet({ s, sec, onClose, toast }: { s: Scene; sec: number; onClose: () => void; toast: Toast }) {
  const st = useStore().s!,
    [t, setT] = useState(''),
    [err, setErr] = useState(''),
    [busy, setBusy] = useState(false),
    ta = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    ta.current?.focus()
  }, [])
  const send = async () => {
    if (!t.trim()) return setErr('Write something first.')
    setBusy(true)
    try {
      await rpc('send_reply', { p_scene: s.id, p_text: t, p_sec: Math.floor(sec) })
      await refresh()
      toast(`Sent. If ${s.name} accepts, a chat opens.`)
      onClose()
    } catch (e) {
      setErr(say(e))
      setBusy(false)
    }
  }
  return (
    <Sheet title={`Reply to ${s.name}`} onClose={onClose}>
      <blockquote>
        {Q[s.q].text}
        <cite>at 0:{String(Math.min(15, Math.floor(sec))).padStart(2, '0')}</cite>
      </blockquote>
      <div className="chips">
        {OPENERS.map(o => (
          <button
            key={o}
            className="chip"
            onClick={() => {
              setT(o + ' ')
              ta.current?.focus()
            }}
          >
            {o}
          </button>
        ))}
      </div>
      <textarea
        id="reply"
        ref={ta}
        rows={3}
        maxLength={MAX_REPLY}
        value={t}
        placeholder="Say something better than hi"
        aria-label="Your reply"
        onChange={e => {
          setT(e.target.value)
          setErr('')
        }}
      />
      <p className="hint">
        {MAX_REPLY - t.length} characters left. {st.replies_left} {st.replies_left === 1 ? 'reply' : 'replies'} left
        today.
      </p>
      {st.mine.find(m => m.status === 'live')?.face === 'reveal' && (
        <p className="hint strong">
          Your face is hidden in your scene. Sending this lets {s.name} see it before deciding.
        </p>
      )}
      {err && (
        <p className="err" role="alert">
          {err}
        </p>
      )}
      <footer>
        <button className="go" disabled={busy} onClick={send}>
          {busy ? 'Sending' : 'Send reply'}
        </button>
      </footer>
    </Sheet>
  )
}
const REASONS: [string, string][] = [
  ['nudity', 'Nudity or sexual content'],
  ['impersonation', 'Pretending to be someone else'],
  ['harassment', 'Harassment, hate or threats'],
  ['underage', 'Looks under 18'],
  ['other', 'Something else'],
]
export function ReportSheet({
  person,
  name,
  scene,
  chat,
  match,
  onClose,
  toast,
  onGone,
}: {
  person: string
  name: string
  scene?: string | null
  chat?: { from: string; text: string }[]
  match?: string
  onClose: () => void
  toast: Toast
  onGone?: () => void
}) {
  const [inc, setInc] = useState(false),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState('')
  const act = async (f: () => Promise<unknown>, done: string, gone: boolean) => {
    setBusy(true)
    setErr('')
    try {
      await f()
      await refresh()
      if (gone) {
        dropPerson(person)
        onGone?.()
      }
      toast(done)
      onClose()
    } catch (e) {
      setErr(say(e))
      setBusy(false)
    }
  }
  return (
    <Sheet title="Report or block" onClose={onClose}>
      {chat && chat.length > 0 && (
        <label className="tick">
          <input type="checkbox" checked={inc} onChange={e => setInc(e.target.checked)} />
          Send the reviewer our last {Math.min(20, chat.length)} messages. They can't read them otherwise.
        </label>
      )}
      <div className="menu">
        {REASONS.map(([k, l]) => (
          <button
            key={k}
            disabled={busy}
            onClick={() =>
              act(
                () =>
                  rpc('report', {
                    p_person: person,
                    p_scene: scene ?? null,
                    p_reason: k,
                    p_evidence: inc ? chat!.slice(-20) : null,
                  }),
                'Reported. A reviewer will look at it.',
                !chat,
              )
            }
          >
            {l}
          </button>
        ))}
        {match && (
          <button
            disabled={busy}
            onClick={() => act(() => rpc('unmatch', { p_match: match }), `You and ${name} are unmatched.`, true)}
          >
            Unmatch
          </button>
        )}
        <button
          className="bad"
          disabled={busy}
          onClick={() =>
            act(() => rpc('block_person', { p_id: person }), `${name} is blocked. They won't be told.`, true)
          }
        >
          Block {name}
        </button>
      </div>
      {err && (
        <p className="err" role="alert">
          {err}
        </p>
      )}
      <p className="hint">{name} won't know it was you.</p>
    </Sheet>
  )
}
export function PersonSheet({
  p,
  onClose,
}: {
  p: { owner: string; name: string; age: number; city: string }
  onClose: () => void
}) {
  const [all, setAll] = useState<Scene[] | null>(null),
    [n, setN] = useState(0)
  useEffect(() => {
    rpc<Scene[]>('person', { p_id: p.owner })
      .then(setAll)
      .catch(() => setAll([]))
  }, [])
  return (
    <Sheet title={`${p.name}, ${p.age}`} onClose={onClose}>
      <p className="hint">{p.city}</p>
      {all && !all.length && <p>No scenes to show right now.</p>}
      <div className="shots">
        {all?.map((x, i) => (
          <button key={x.id} aria-pressed={i === n} onClick={() => setN(i)}>
            <Clip path={x.file} on={i === n} muted={i !== n} />
            <span>{Q[x.q].text}</span>
          </button>
        ))}
      </div>
    </Sheet>
  )
}
