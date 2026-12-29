import { useEffect, useRef, useState } from 'react'
import { ready, sb } from './api'
import { get, refresh, useStore } from './store'
import { Icon, Logo } from './ui'
import { Closed, Join, Welcome } from './Onboarding'
import { Feed } from './Feed'
import { Recorder } from './Recorder'
import { Chat, Inbox } from './Inbox'
import { You } from './You'
import { Desk } from './Desk'
type Tab = 'scenes' | 'replies' | 'you'
export default function App() {
  const st = useStore(),
    s = st.s,
    [tab, setTab] = useState<Tab>('scenes'),
    [rec, setRec] = useState<boolean | string>(false),
    [desk, setDesk] = useState(false),
    [chat, setChat] = useState<string | null>(null),
    [note, setNote] = useState(''),
    timer = useRef(0),
    before = useRef<{ i: number; m: number } | null>(null)
  const toast = (t: string) => {
    setNote(t)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setNote(''), 4200)
  }
  useEffect(() => {
    if (!ready) return
    const go = () => {
      if (!document.hidden && navigator.onLine) refresh().catch(() => {})
    }
    go()
    const i = setInterval(() => get().phase === 'in' && go(), 15000)
    document.addEventListener('visibilitychange', go)
    addEventListener('online', go)
    const { data } = sb.auth.onAuthStateChange(e => {
      if (e === 'SIGNED_OUT' && get().phase !== 'out') setTimeout(go)
    })
    return () => {
      clearInterval(i)
      document.removeEventListener('visibilitychange', go)
      removeEventListener('online', go)
      data.subscription.unsubscribe()
    }
  }, [])
  useEffect(() => {
    if (!s) {
      before.current = null
      return
    }
    const b = before.current,
      n = { i: s.incoming.length, m: s.matches.length }
    if (b && n.i > b.i) toast('Someone replied to your scene.')
    else if (b && n.m > b.m && !chat) toast(`${s.matches[0].name} is a match. Say something.`)
    before.current = n
  }, [s])
  useEffect(() => {
    if (st.phase !== 'in') {
      setTab('scenes')
      setRec(false)
      setDesk(false)
      setChat(null)
    }
  }, [st.phase])
  const m = s?.matches.find(x => x.id === chat)
  let view
  if (!ready)
    view = (
      <main className="plain center">
        <h1>Almost there</h1>
        <p>Open config.js and add your Supabase project URL and publishable key.</p>
      </main>
    )
  else if (st.phase === 'loading')
    view = (
      <main className="hello" aria-busy="true">
        <div className="pitch">
          <h1>
            <Logo />
          </h1>
        </div>
      </main>
    )
  else if (st.phase === 'offline')
    view = (
      <main className="plain center">
        <h1>Can't connect</h1>
        <p>Check your internet, then try again.</p>
        <button className="go" onClick={() => refresh().catch(() => {})}>
          Try again
        </button>
      </main>
    )
  else if (st.phase === 'out') view = <Welcome />
  else if (st.phase === 'refused' || st.phase === 'banned') view = <Closed />
  else if (st.phase === 'join' || !s) view = <Join />
  else if (desk && st.admin) view = <Desk onBack={() => setDesk(false)} toast={toast} />
  else if (rec || (!s.mine.some(x => x.status !== 'rejected') && tab === 'scenes'))
    view = (
      <Recorder
        start={typeof rec === 'string' ? rec : undefined}
        first={!s.mine.length}
        onClose={() => {
          setRec(false)
          setTab(s.mine.length ? 'you' : 'scenes')
        }}
        onDone={x => {
          setRec(false)
          toast(x === 'live' ? 'Your scene is up.' : "Posted. It'll go up once it's been checked.")
        }}
      />
    )
  else if (m) view = <Chat key={m.id} m={m} onBack={() => setChat(null)} toast={toast} />
  else
    view = (
      <>
        <main className="view">
          {tab === 'scenes' && <Feed toast={toast} answer={setRec} />}
          {tab === 'replies' && <Inbox open={setChat} toast={toast} />}
          {tab === 'you' && <You toast={toast} record={() => setRec(true)} desk={() => setDesk(true)} />}
        </main>
        <nav className="tabs" aria-label="Main">
          <button aria-current={tab === 'scenes' ? 'page' : undefined} onClick={() => setTab('scenes')}>
            <Icon n="scenes" />
            Scenes
          </button>
          <button className="make" onClick={() => setRec(true)}>
            <Icon n="plus" size={24} />
            <span>Make a scene</span>
          </button>
          <button aria-current={tab === 'replies' ? 'page' : undefined} onClick={() => setTab('replies')}>
            <Icon n="chat" />
            Replies
            {s.incoming.length > 0 && (
              <b className="dot" aria-label={`${s.incoming.length} waiting`}>
                {s.incoming.length}
              </b>
            )}
          </button>
          <button aria-current={tab === 'you' ? 'page' : undefined} onClick={() => setTab('you')}>
            <Icon n="you" />
            You
          </button>
        </nav>
      </>
    )
  return (
    <div className="stage">
      <aside>
        <Logo />
        <p>One wild question. Fifteen seconds. Twenty people a day.</p>
      </aside>
      <div className="phone">
        {view}
        <div className="toast" role="status" aria-live="polite">
          {note && <span>{note}</span>}
        </div>
      </div>
    </div>
  )
}
