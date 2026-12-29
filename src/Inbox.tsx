import { useCallback, useEffect, useRef, useState } from 'react'
import { Q, hue, type Cipher, type Match } from './model'
import { rpc, say } from './api'
import { refresh, startFresh, unlockWith, useStore } from './store'
import { safetyNumber, seal, unseal } from './crypto'
import { Clip, PersonSheet, ReportSheet, type Toast } from './Feed'
import { Icon, Sheet } from './ui'
function Last({ m, me, locked }: { m: Match; me: string; locked: boolean }) {
  const [t, setT] = useState('')
  useEffect(() => {
    let live = true
    if (!m.last) setT(m.opener_text)
    else unseal(m.id, m.person, m.last).then(x => live && setT(x ?? 'Encrypted message'))
    return () => {
      live = false
    }
  }, [m.last?.id, locked])
  return (
    <>
      {(m.last?.sender ?? m.opener) === me && 'You: '}
      {t}
    </>
  )
}
export function Inbox({ open, toast }: { open: (id: string) => void; toast: Toast }) {
  const st = useStore(),
    s = st.s!,
    [busy, setBusy] = useState('')
  const answer = async (id: string, ok: boolean) => {
    setBusy(id)
    try {
      const m = await rpc<string>('answer_reply', { p_id: id, p_accept: ok })
      await refresh()
      if (ok) open(m)
      else toast("Ignored. They won't be told.")
    } catch (e) {
      toast(say(e))
      refresh().catch(() => {})
    } finally {
      setBusy('')
    }
  }
  return (
    <div className="scroll">
      <h1>Replies</h1>
      {st.locked && <Locked />}
      {s.incoming.map(i => (
        <article className="ask" data-c={hue(i.scene.q)} key={i.id}>
          <Clip path={i.scene.file} on muted />
          <div>
            <h2>
              {i.scene.name}, {i.scene.age}
            </h2>
            <p className="said">{i.text}</p>
            <p className="hint">
              About your answer to "{Q[i.my_q]?.text}"
              {i.scene.face === 'reveal' && `. ${i.scene.name}'s face is hidden from everyone else.`}
            </p>
            <div className="two">
              <button className="plainbtn" disabled={!!busy} onClick={() => answer(i.id, false)}>
                Ignore
              </button>
              <button className="go" disabled={!!busy} onClick={() => answer(i.id, true)}>
                Accept
              </button>
            </div>
          </div>
        </article>
      ))}
      {s.matches.length > 0 && (
        <>
          <h2>Chats</h2>
          <div className="rows">
            {s.matches.map(m => (
              <button key={m.id} onClick={() => open(m.id)}>
                <Clip path={m.scene?.file} on={false} muted />
                <span>
                  <b>{m.name}</b>
                  <Last m={m} me={s.me.id} locked={st.locked} />
                </span>
              </button>
            ))}
          </div>
        </>
      )}
      {s.sent.length > 0 && (
        <>
          <h2>Sent</h2>
          <div className="rows">
            {s.sent.map(x => (
              <div key={x.id}>
                <Clip path={x.scene.file} on={false} muted />
                <span>
                  <b>{x.scene.name}</b>You: {x.text}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
      {!s.incoming.length && !s.matches.length && !s.sent.length && (
        <p className="empty">Nothing yet. Reply to a scene that made you laugh, and it'll show up here.</p>
      )}
    </div>
  )
}
/** This account's chat key lives on another device. */
function Locked() {
  const [c, setC] = useState(''),
    [err, setErr] = useState(''),
    [ask, setAsk] = useState(false),
    [busy, setBusy] = useState(false)
  return (
    <section className="note">
      <h2>Your chats are locked on this device</h2>
      <p>They're encrypted with a key on the phone you joined with. Enter your recovery code to open them here.</p>
      <form
        onSubmit={async e => {
          e.preventDefault()
          setBusy(true)
          if (!(await unlockWith(c))) setErr("That code doesn't match. Check each letter.")
          setBusy(false)
        }}
      >
        <label>
          Recovery code
          <input
            id="code"
            value={c}
            autoComplete="off"
            autoCapitalize="characters"
            onChange={e => {
              setC(e.target.value)
              setErr('')
            }}
          />
        </label>
        {err && (
          <p className="err" role="alert">
            {err}
          </p>
        )}
        <button className="go" disabled={busy || !c.trim()}>
          Unlock chats
        </button>
        <button type="button" className="link" onClick={() => setAsk(true)}>
          I don't have it
        </button>
      </form>
      {ask && (
        <Sheet title="Start with a new key?" onClose={() => setAsk(false)}>
          <p>
            You can chat again from now on, but older messages won't open on this device. Nobody, including us, can
            recover them without the code.
          </p>
          <footer>
            <button className="plainbtn" onClick={() => setAsk(false)}>
              Go back
            </button>
            <button className="go danger" onClick={() => startFresh().catch(e => setErr(say(e)))}>
              Start fresh
            </button>
          </footer>
        </Sheet>
      )}
    </section>
  )
}
const PLANS = ['Chai on Saturday, somewhere busy?', 'Bookshop, worst cover wins?', 'Momos, whoever cries first pays?']
type Line = { id: number | string; mine: boolean; text: string | null; state?: 'sending' | 'failed' }
export function Chat({ m, onBack, toast }: { m: Match; onBack: () => void; toast: Toast }) {
  const st = useStore(),
    me = st.s!.me.id,
    [lines, setLines] = useState<Line[]>([]),
    [out, setOut] = useState<Line[]>([]),
    [t, setT] = useState(''),
    [sheet, setSheet] = useState<'' | 'more' | 'who' | 'plan' | 'lock'>(''),
    [num, setNum] = useState(''),
    [ready, setReady] = useState(false),
    last = useRef(0),
    end = useRef<HTMLDivElement>(null),
    going = useRef(false)
  const pull = useCallback(async () => {
    if (going.current || document.hidden) return
    going.current = true
    try {
      const c = await rpc<Cipher[]>('get_messages', { p_match: m.id, p_after: last.current })
      if (c.length) {
        const n = await Promise.all(
          c.map(async x => ({ id: x.id, mine: x.sender === me, text: await unseal(m.id, m.person, x) })),
        )
        last.current = c.at(-1)!.id
        setLines(l => [...l, ...n.filter(x => !l.some(y => y.id === x.id))])
        setOut(o => o.filter(x => !n.some(y => y.id === x.id)))
      }
      setReady(true)
    } catch (e) {
      if (/not_allowed/.test(String(e))) {
        toast('This chat has ended.')
        refresh().catch(() => {})
        onBack()
      }
    } finally {
      going.current = false
    }
  }, [m.id])
  useEffect(() => {
    last.current = 0
    setLines([])
    pull()
    const i = setInterval(pull, 2500),
      v = () => pull()
    document.addEventListener('visibilitychange', v)
    return () => {
      clearInterval(i)
      document.removeEventListener('visibilitychange', v)
    }
  }, [pull, st.locked, m.public_key])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [lines.length, out.length])
  const say1 = async (text: string, old?: Line) => {
    const x = text.trim()
    if (!x) return
    const id = old?.id ?? 'o' + Date.now() + Math.random()
    setOut(o => [...o.filter(y => y.id !== id), { id, mine: true, text: x, state: 'sending' }])
    if (!old) setT('')
    try {
      const c = await seal(m.id, m.person, x),
        n = await rpc<number>('send_message', { p_match: m.id, p_iv: c.iv, p_ct: c.ct })
      setOut(o => o.map(y => (y.id === id ? { ...y, id: n, state: undefined } : y)))
      pull()
    } catch {
      setOut(o => o.map(y => (y.id === id ? { ...y, state: 'failed' } : y)))
    }
  }
  const all = [...lines, ...out.filter(o => !lines.some(l => l.id === o.id))]
  if (st.locked)
    return (
      <main className="chat">
        <header className="bar">
          <button className="icon" onClick={onBack} aria-label="Back to replies">
            <Icon n="back" />
          </button>
        </header>
        <div className="scroll">
          <Locked />
        </div>
      </main>
    )
  return (
    <main className="chat">
      <header className="bar">
        <button className="icon" onClick={onBack} aria-label="Back to replies">
          <Icon n="back" />
        </button>
        <button className="face" onClick={() => setSheet('who')}>
          <Clip path={m.scene?.file} on muted />
          <strong>
            {m.name}, {m.age}
          </strong>
        </button>
        <button className="icon" onClick={() => setSheet('more')} aria-label="Report, unmatch or block">
          <Icon n="more" />
        </button>
      </header>
      <div className="msgs" aria-live="polite">
        <button
          className="hint lockline"
          onClick={() => {
            safetyNumber(m.person).then(setNum)
            setSheet('lock')
          }}
        >
          End-to-end encrypted. Only you and {m.name} can read this.
        </button>
        <p className={m.opener === me ? 'me' : 'them'}>{m.opener_text}</p>
        {st.changed.includes(m.person) && (
          <p className="hint strong">
            {m.name}'s security key changed, probably because of a new phone. Tap the line above to check it's really
            them.
          </p>
        )}
        {all.map(x => (
          <div key={x.id} className={'line ' + (x.mine ? 'mineline' : '')}>
            <p className={(x.mine ? 'me' : 'them') + (x.text === null ? ' shut' : '')}>
              {x.text ?? "This message can't be opened on this device."}
            </p>
            {x.state === 'failed' && (
              <button className="link bad" onClick={() => say1(x.text!, x)}>
                Not sent. Try again
              </button>
            )}
          </div>
        ))}
        <div ref={end} />
      </div>
      {ready && all.length > 3 && (
        <button className="planbar" onClick={() => setSheet('plan')}>
          This is going well. Suggest a plan
        </button>
      )}
      <form
        onSubmit={e => {
          e.preventDefault()
          say1(t)
        }}
      >
        <input
          id="msg"
          value={t}
          maxLength={1000}
          autoComplete="off"
          placeholder="Message"
          aria-label={`Message ${m.name}`}
          onChange={e => setT(e.target.value)}
        />
        <button className="icon" aria-label="Send" disabled={!t.trim()}>
          <Icon n="send" />
        </button>
      </form>
      {sheet === 'plan' && (
        <Sheet title="Suggest a plan" onClose={() => setSheet('')}>
          <div className="menu">
            {PLANS.map(x => (
              <button
                key={x}
                onClick={() => {
                  say1(x)
                  setSheet('')
                }}
              >
                {x}
              </button>
            ))}
          </div>
          <p className="hint">Meet somewhere public, tell a friend where you'll be, and sort out your own way home.</p>
        </Sheet>
      )}
      {sheet === 'lock' && (
        <Sheet title="Check it's private" onClose={() => setSheet('')}>
          <p>
            Compare this number with {m.name}, in person or on a call. If it matches on both phones, nobody is in the
            middle.
          </p>
          <p className="num">{num}</p>
          <p className="hint">We can see that you two are chatting and when, but not what you say.</p>
        </Sheet>
      )}
      {sheet === 'more' && (
        <ReportSheet
          person={m.person}
          name={m.name}
          scene={m.scene?.id}
          match={m.id}
          chat={[
            { from: m.opener === me ? 'reporter' : m.name, text: m.opener_text },
            ...all.filter(x => x.text).map(x => ({ from: x.mine ? 'reporter' : m.name, text: x.text! })),
          ]}
          onClose={() => setSheet('')}
          toast={toast}
          onGone={onBack}
        />
      )}
      {sheet === 'who' && (
        <PersonSheet p={{ owner: m.person, name: m.name, age: m.age, city: m.city }} onClose={() => setSheet('')} />
      )}
    </main>
  )
}
