import { useEffect, useRef, type ReactNode } from 'react'
const paths: Record<string, string> = {
  play: 'M8 5.5v13l11-6.5z',
  scenes: 'M4 6h16v12H4zM4 10h16M8 6l2 4M14 6l2 4',
  reply: 'M4 5h16v11H11l-5 4v-4H4z',
  plus: 'M12 5v14M5 12h14',
  chat: 'M12 20.5S3.5 15.6 3.5 9.6C3.5 6.8 5.6 5 7.9 5c1.8 0 3.2 1 4.1 2.5C12.9 6 14.3 5 16.1 5c2.3 0 4.4 1.8 4.4 4.6 0 6-8.5 10.9-8.5 10.9z',
  you: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4.5 20.5c1-4 4-5.5 7.5-5.5s6.5 1.500 7.500 5.500',
  shuffle:
    'M4 7h3.500l9 10H20M4 17h3.500l2.500-2.800M14 9.800L16.500 7H20M17.500 4.500L20 7l-2.500 2.500M17.500 14.500L20 17l-2.500 2.500',
  filter: 'M4 7h16M7 12h10M10 17h4',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  sound: 'M4 10v4h3.500L12 18V6L7.500 10zM15.500 9a4.200 4.200 0 010 6M18 6.500a8 8 0 010 11',
  mute: 'M4 10v4h3.500L12 18V6L7.500 10zM16 10l4 4M20 10l-4 4',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6L6 18',
  send: 'M4 12l16-7-6 15-3-6z',
  trash: 'M5 7h14M10 7V4.500h4V7M7 7l1 13h8l1-13',
}
export const Icon = ({ n, size = 24 }: { n: string; size?: number }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={n === 'play' ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth={n === 'more' ? 3.4 : 1.7}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={paths[n]} />
  </svg>
)
/** The wordmark: the last letters have slipped a little off their hinge. */
export const Logo = () => (
  <span className="logo" role="img" aria-label="Unhinged">
    <span aria-hidden="true">unhin</span>
    <i aria-hidden="true">ged</i>
  </span>
)
/** The question, set large in italic. It is the one loud thing on every screen. */
export const Sign = ({ children, small }: { children: ReactNode; small?: boolean }) => (
  <div className={'sign' + (small ? ' small' : '')}>{children}</div>
)
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current()
      if (e.key === 'Tab' && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>('button:not(:disabled),input,textarea,a[href]')]
        if (!f.length) return
        if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === ref.current)) {
          e.preventDefault()
          f.at(-1)!.focus()
        } else if (!e.shiftKey && document.activeElement === f.at(-1)) {
          e.preventDefault()
          f[0].focus()
        }
      }
    }
    addEventListener('keydown', k)
    return () => {
      removeEventListener('keydown', k)
      was?.focus?.()
    }
  }, [])
  return (
    <div className="scrim" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <header>
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label="Close">
            <Icon n="close" />
          </button>
        </header>
        {children}
      </div>
    </div>
  )
}
