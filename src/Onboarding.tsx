import { useEffect, useState, type FormEvent } from 'react'
import { MIN_AGE } from './config'
import { GENDERS, hue, questions, type Gender } from './model'
import { rpc, say, sb } from './api'
import { refresh, signOut, useStore } from './store'
import { Icon, Logo, Sign } from './ui'
import { Legal } from './Legal'
const SHOW = ['wedding', 'ex', 'month', 'illegal', 'food', 'rishta', 'redflag', 'villain'].map(i =>
  questions.find(q => q.id === i)!,
)
export function Welcome() {
  const [step, setStep] = useState<'hi' | 'new' | 'old'>('hi'),
    [n, setN] = useState(0),
    [email, setEmail] = useState(''),
    [pw, setPw] = useState(''),
    [err, setErr] = useState(''),
    [busy, setBusy] = useState(false),
    [legal, setLegal] = useState(false)
  useEffect(() => {
    if (step !== 'hi' || matchMedia('(prefers-reduced-motion:reduce)').matches) return
    const t = setInterval(() => setN(x => (x + 1) % SHOW.length), 2800)
    return () => clearInterval(t)
  }, [step])
  const go = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    if (!/\S+@\S+\.\S+/.test(email)) return setErr('Enter your email address.')
    if (step === 'new' && pw.length < 8) return setErr('Use at least 8 characters for your password.')
    setBusy(true)
    try {
      const c = { email: email.trim(), password: pw },
        { data, error } = step === 'new' ? await sb.auth.signUp(c) : await sb.auth.signInWithPassword(c)
      if (error) throw error
      if (!data.session) return setErr('Check your email for a link to confirm your account, then log in.')
      await refresh()
    } catch (x) {
      setErr(say(x))
    } finally {
      setBusy(false)
    }
  }
  if (step === 'hi')
    return (
      <main className="hello" data-c={hue(SHOW[n].id)}>
        <Sign>{SHOW[n].text}</Sign>
        <div className="pitch">
          <h1>
            <Logo />
          </h1>
          <p>Answer in 15 seconds. Meet the people who'd have said something worse.</p>
          <button className="go" onClick={() => setStep('new')}>
            Join with an invite
          </button>
          <button className="plainbtn" onClick={() => setStep('old')}>
            Log in
          </button>
          <small>
            18+ only.{' '}
            <button className="link" onClick={() => setLegal(true)}>
              Rules and privacy
            </button>
          </small>
        </div>
        {legal && <Legal onClose={() => setLegal(false)} />}
      </main>
    )
  return (
    <main className="plain">
      <header className="bar">
        <button
          className="icon"
          onClick={() => {
            setStep('hi')
            setErr('')
          }}
          aria-label="Back"
        >
          <Icon n="back" />
        </button>
      </header>
      <form onSubmit={go} noValidate>
        <h1>{step === 'new' ? 'Make an account' : 'Welcome back'}</h1>
        <label>
          Email
          <input
            id="email"
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            id="pw"
            type="password"
            autoComplete={step === 'new' ? 'new-password' : 'current-password'}
            value={pw}
            onChange={e => setPw(e.target.value)}
          />
        </label>
        {err && (
          <p className="err" role="alert">
            {err}
          </p>
        )}
        <button className="go" disabled={busy}>
          {busy ? 'One moment' : step === 'new' ? 'Make account' : 'Log in'}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setStep(step === 'new' ? 'old' : 'new')
            setErr('')
          }}
        >
          {step === 'new' ? 'I already have an account' : "I'm new here"}
        </button>
      </form>
    </main>
  )
}
export function Join() {
  const [step, setStep] = useState(1),
    [name, setName] = useState(''),
    [dob, setDob] = useState(''),
    [city, setCity] = useState(''),
    [gender, setGender] = useState<Gender | null>(null),
    [want, setWant] = useState<Gender[]>([]),
    [invite, setInvite] = useState(''),
    [ok1, setOk1] = useState(false),
    [ok2, setOk2] = useState(false),
    [ok3, setOk3] = useState(false),
    [err, setErr] = useState(''),
    [busy, setBusy] = useState(false),
    [legal, setLegal] = useState(false)
  const next = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    if (step === 1) {
      if (!name.trim()) return setErr('Add your first name.')
      if (!dob) return setErr('Add your date of birth.')
      if (!city.trim()) return setErr('Add your city or college.')
      return setStep(2)
    }
    if (step === 2) {
      if (!gender) return setErr('Pick one for yourself.')
      if (!want.length) return setErr('Pick at least one group to meet.')
      return setStep(3)
    }
    if (!invite.trim()) return setErr('Add your invite code.')
    if (!ok1 || !ok2 || !ok3) return setErr('All three need a tick before you can join.')
    setBusy(true)
    try {
      const r = await rpc<string>('join_app', {
        p_name: name.trim(),
        p_dob: dob,
        p_gender: gender,
        p_want: want,
        p_city: city.trim(),
        p_invite: invite,
      })
      if (r === 'bad_invite') return setErr("That invite code doesn't work, or it's been used up.")
      await refresh()
    } catch (x) {
      setErr(say(x))
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="plain">
      <header className="bar">
        {step > 1 ? (
          <button
            className="icon"
            onClick={() => {
              setErr('')
              setStep(step - 1)
            }}
            aria-label="Back"
          >
            <Icon n="back" />
          </button>
        ) : (
          <button className="link" onClick={signOut}>
            Log out
          </button>
        )}
        <span>{step} of 3</span>
      </header>
      <form onSubmit={next} noValidate>
        {step === 1 && (
          <>
            <h1>First, the basics</h1>
            <label>
              First name
              <input
                id="name"
                value={name}
                maxLength={24}
                autoComplete="given-name"
                onChange={e => setName(e.target.value)}
              />
            </label>
            <label>
              Date of birth
              <input id="dob" type="date" value={dob} autoComplete="bday" onChange={e => setDob(e.target.value)} />
              <small>People see your age, never the date. You can't change this later.</small>
            </label>
            <label>
              City or college
              <input id="city" value={city} maxLength={40} onChange={e => setCity(e.target.value)} />
            </label>
          </>
        )}
        {step === 2 && (
          <>
            <h1>Who are you into?</h1>
            <fieldset>
              <legend>I'm a</legend>
              {GENDERS.map(([v, l]) => (
                <button type="button" key={v} className="chip" aria-pressed={gender === v} onClick={() => setGender(v)}>
                  {l}
                </button>
              ))}
            </fieldset>
            <Want want={want} setWant={setWant} />
          </>
        )}
        {step === 3 && (
          <>
            <h1>A few house rules</h1>
            <ul className="rules">
              <li>No nudity or sexual content.</li>
              <li>No threats, hate or pestering.</li>
              <li>Be yourself. Only film people who said yes.</li>
            </ul>
            <label>
              Invite code
              <input
                id="invite"
                value={invite}
                autoCapitalize="characters"
                autoComplete="off"
                onChange={e => setInvite(e.target.value)}
              />
            </label>
            <label className="tick">
              <input id="ok1" type="checkbox" checked={ok1} onChange={e => setOk1(e.target.checked)} />
              I'm {MIN_AGE} or older and I'll follow the rules.
            </label>
            <label className="tick">
              <input id="ok2" type="checkbox" checked={ok2} onChange={e => setOk2(e.target.checked)} />
              Use my details to run my profile and choose who I see.
            </label>
            <label className="tick">
              <input id="ok3" type="checkbox" checked={ok3} onChange={e => setOk3(e.target.checked)} />
              Store my videos, show them to other members, and let a reviewer watch any that get reported.
            </label>
            <button type="button" className="link" onClick={() => setLegal(true)}>
              Read the rules and privacy notes
            </button>
          </>
        )}
        {err && (
          <p className="err" role="alert">
            {err}
          </p>
        )}
        <button className="go" disabled={busy}>
          {step === 3 ? (busy ? 'One moment' : 'Agree and join') : 'Continue'}
        </button>
      </form>
      {legal && <Legal onClose={() => setLegal(false)} />}
    </main>
  )
}
export function Want({ want, setWant }: { want: Gender[]; setWant: (w: Gender[]) => void }) {
  return (
    <fieldset>
      <legend>Show me</legend>
      {GENDERS.map(([v, , l]) => (
        <button
          type="button"
          key={v}
          className="chip"
          aria-pressed={want.includes(v)}
          onClick={() => setWant(want.includes(v) ? want.filter(x => x !== v) : [...want, v])}
        >
          {l}
        </button>
      ))}
    </fieldset>
  )
}
export function Closed() {
  const p = useStore().phase
  return (
    <main className="plain center">
      <h1>{p === 'refused' ? `Come back when you're ${MIN_AGE}.` : 'This account is closed.'}</h1>
      <p>
        {p === 'refused'
          ? "Unhinged is for adults only, so we can't let you in yet."
          : "It broke the house rules. If you think that's a mistake, write to the address in Rules and privacy."}
      </p>
      <button className="link" onClick={signOut}>
        Log out
      </button>
    </main>
  )
}
