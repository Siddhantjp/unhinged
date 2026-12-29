import { useEffect, useRef, useState } from 'react'
import { MAX_SECONDS } from './config'
import { dailyQuestions, hue, Q, type Face, type Question } from './model'
import { rpc, say, upload } from './api'
import { get, refresh } from './store'
import { Icon, Sign } from './ui'
const mime = () =>
  ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].find(
    t => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t),
  ) ?? ''
type Take = { clear: Blob; blur: Blob | null; cu: string; bu: string }
export function Recorder({
  start: startWith,
  first,
  onClose,
  onDone,
}: {
  start?: string
  first: boolean
  onClose: () => void
  onDone: (status: string) => void
}) {
  const [q, setQ] = useState<Question | null>(null),
    [cam, setCam] = useState<'off' | 'ask' | 'on' | 'no'>('off'),
    [left, setLeft] = useState<number | null>(null),
    [take, setTake] = useState<Take | null>(null),
    [face, setFace] = useState<Face | null>(null),
    [busy, setBusy] = useState(''),
    [bad, setBad] = useState('')
  const live = useRef<HTMLVideoElement>(null),
    stream = useRef<MediaStream | null>(null),
    stop = useRef<() => void>(() => {}),
    gone = useRef(false),
    made = useRef<{ id: string; face: Face } | null>(null)
  const off = () => {
    stream.current?.getTracks().forEach(t => t.stop())
    stream.current = null
  }
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      stop.current()
      off()
    }
  }, [])
  useEffect(() => {
    if (cam === 'on' && live.current && stream.current) {
      live.current.srcObject = stream.current
      live.current.play().catch(() => {})
    }
  }, [cam, take])
  const start = async (x: Question) => {
    setQ(x)
    setCam('ask')
    try {
      const m = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 540 }, height: { ideal: 960 }, frameRate: { ideal: 24, max: 30 } },
        audio: true,
      })
      if (gone.current) return m.getTracks().forEach(t => t.stop())
      if (!mime()) throw 0
      stream.current = m
      setCam('on')
    } catch {
      off()
      setCam('no')
    }
  }
  useEffect(() => {
    if (startWith) start(Q[startWith])
  }, [])
  const record = () => {
    const m = stream.current!,
      v = live.current!,
      type = mime(),
      parts: [Blob[], Blob[]] = [[], []],
      recs: MediaRecorder[] = []
    const opt = { mimeType: type, videoBitsPerSecond: 600_000, audioBitsPerSecond: 48_000 }
    const a = new MediaRecorder(m, opt)
    a.ondataavailable = e => {
      if (e.data.size) parts[0].push(e.data)
    }
    recs.push(a)
    // The blurred copy is made here, on the phone: each frame is shrunk to a few pixels, so the face can't be recovered from it.
    let raf = 0
    try {
      const big = document.createElement('canvas'),
        tiny = document.createElement('canvas'),
        w = 270,
        h = Math.round((270 * v.videoHeight) / v.videoWidth) || 480
      big.width = w
      big.height = h
      tiny.width = 12
      tiny.height = Math.max(4, Math.round((12 * h) / w))
      const g = big.getContext('2d')!,
        k = tiny.getContext('2d')!
      g.imageSmoothingQuality = 'high'
      const draw = () => {
        k.drawImage(v, 0, 0, tiny.width, tiny.height)
        g.drawImage(tiny, 0, 0, w, h)
        raf = requestAnimationFrame(draw)
      }
      draw()
      const bs = big.captureStream(24)
      m.getAudioTracks().forEach(t => bs.addTrack(t))
      const b = new MediaRecorder(bs, { ...opt, videoBitsPerSecond: 160_000 })
      b.ondataavailable = e => {
        if (e.data.size) parts[1].push(e.data)
      }
      recs.push(b)
    } catch {
      /* this phone can't make the blurred copy: "Reveal on match" stays unavailable */
    }
    const ended = Promise.all(
      recs.map(
        r =>
          new Promise(ok => {
            r.onstop = ok
          }),
      ),
    )
    recs.forEach(r => r.start(500))
    let n = MAX_SECONDS
    setLeft(n)
    const t = setInterval(() => {
      n--
      setLeft(n)
      if (n <= 0) stop.current()
    }, 1000)
    stop.current = () => {
      clearInterval(t)
      recs.forEach(r => r.state !== 'inactive' && r.stop())
      stop.current = () => {}
    }
    ended.then(() => {
      cancelAnimationFrame(raf)
      if (gone.current) return
      const c = new Blob(parts[0], { type }),
        b = parts[1].length ? new Blob(parts[1], { type }) : null
      setLeft(null)
      setTake({ clear: c, blur: b, cu: URL.createObjectURL(c), bu: b ? URL.createObjectURL(b) : '' })
    })
  }
  const again = () => {
    if (take) {
      URL.revokeObjectURL(take.cu)
      URL.revokeObjectURL(take.bu)
    }
    setTake(null)
    setFace(null)
    setBad('')
    made.current = null
  }
  const post = async () => {
    if (busy || !take || !face) return
    setBad('')
    setBusy('Uploading')
    try {
      if (made.current?.face !== face)
        made.current = { id: await rpc<string>('new_scene', { p_q: q!.id, p_face: face }), face }
      const base = `${get().s!.me.id}/${made.current!.id}/`
      await upload(base + 'clear', take.clear)
      if (take.blur) await upload(base + 'blur', take.blur)
      const st = await rpc<string>('finish_scene', { p_id: made.current!.id })
      off()
      await refresh()
      onDone(st)
    } catch (e) {
      setBad(say(e))
      setBusy('')
    }
  }
  if (!q)
    return (
      <main className="plain rec">
        <header className="bar">
          {!first && (
            <button className="icon" onClick={onClose} aria-label="Close">
              <Icon n="close" />
            </button>
          )}
          <span>Today's questions</span>
        </header>
        <h1>{first ? 'Make your first scene' : 'Make a scene'}</h1>
        <p>
          Pick a question. You get {MAX_SECONDS} seconds to answer it.{first && ' Then you can watch everyone else.'}
        </p>
        <div className="signs">
          {dailyQuestions().map(x => (
            <button key={x.id} data-c={hue(x.id)} onClick={() => start(x)}>
              <Sign>{x.text}</Sign>
            </button>
          ))}
        </div>
      </main>
    )
  const src = take ? (face === 'reveal' ? take.bu : take.cu) : ''
  if (src && take)
    return (
      <main className="shoot">
        <video key={src} src={src} autoPlay loop playsInline />
        <button className="icon back" disabled={!!busy} onClick={again} aria-label="Record again">
          <Icon n="back" />
        </button>
        <Sign small>{q.text}</Sign>
        <div className="choose">
          <h2>How do you want to appear?</h2>
          <div className="two">
            <button aria-pressed={face === 'show'} disabled={!!busy} onClick={() => setFace('show')}>
              <b>Show my face</b>Everyone sees you.
            </button>
            <button aria-pressed={face === 'reveal'} disabled={!!busy || !take.blur} onClick={() => setFace('reveal')}>
              <b>Reveal on match</b>
              {take.blur ? 'Blurred until you match.' : "This phone can't blur video."}
            </button>
          </div>
          {face === 'reveal' && (
            <p className="hint">
              Your voice isn't disguised, so someone may still know it's you. If it's reported, a reviewer sees the
              clear copy.
            </p>
          )}
          {bad && (
            <p className="err" role="alert">
              {bad}
            </p>
          )}
          <button className="go" disabled={!face || !!busy} onClick={post}>
            {busy || 'Post scene'}
          </button>
        </div>
      </main>
    )
  return (
    <main className="shoot">
      <button
        className="icon back"
        onClick={() => {
          stop.current()
          off()
          setQ(null)
          setCam('off')
        }}
        aria-label="Back to questions"
      >
        <Icon n="back" />
      </button>
      <Sign small>{q.text}</Sign>
      {cam === 'on' && <video ref={live} className="mirror" muted playsInline />}
      {cam === 'ask' && <p className="mid">Allow your camera and mic to record.</p>}
      {cam === 'no' && (
        <div className="mid">
          <h2>We can't reach your camera</h2>
          <p>Allow the camera and microphone for this site in your browser settings, then try again.</p>
          <button className="go" onClick={() => start(q)}>
            Try again
          </button>
        </div>
      )}
      {cam === 'on' && (
        <div className="shutter">
          <button
            className={left !== null ? 'live' : ''}
            onClick={() => (left !== null ? stop.current() : record())}
            aria-label={left !== null ? 'Stop recording' : 'Start recording'}
          >
            {left ?? ''}
          </button>
          <span>{left !== null ? 'Tap to stop' : 'Tap to record'}</span>
        </div>
      )}
    </main>
  )
}
