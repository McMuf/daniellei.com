import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, PointerEvent } from 'react'
import { projects } from '../data/projects'
import LoopVideo from '../components/LoopVideo'

const ext = { target: '_blank', rel: 'noopener noreferrer' } as const
const n = projects.length

// shortest signed distance from the front card, so the ring wraps around
function offsetOf(i: number, active: number) {
  let d = (((i - active) % n) + n) % n
  if (d > n / 2) d -= n
  return d
}

export default function Projects() {
  const [active, setActive] = useState(0)
  const go = useCallback((step: number) => setActive(a => (((a + step) % n) + n) % n), [])

  // arrow keys rotate the carousel (unless typing somewhere, or a dialog is open)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as Element | null
      if (t?.closest('input, textarea, [role="dialog"]')) return
      if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'ArrowRight') go(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])

  // swipe / drag to rotate
  const drag = useRef<{ x: number; y: number; id: number } | null>(null)
  const swiped = useRef(false)
  const onPointerDown = (e: PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
    swiped.current = false
  }
  const onPointerUp = (e: PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.x, dy = e.clientY - d.y
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      swiped.current = true
      go(dx < 0 ? 1 : -1)
    }
  }

  return (
    <>
      <h1 className="page-title">projects</h1>
      <p className="page-sub">things I’ve shipped, and a few hackathon weekends</p>

      <section className="carousel" aria-roledescription="carousel" aria-label="Projects">
        <div
          className="carousel-track"
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => { drag.current = null }}
        >
          {projects.map((p, i) => {
            const d = offsetOf(i, active)
            const ad = Math.abs(d)
            const front = d === 0
            // side cards: a click brings them to the front instead of following links
            const onClickCapture = (e: MouseEvent) => {
              if (swiped.current) { e.preventDefault(); e.stopPropagation(); swiped.current = false; return }
              if (!front) { e.preventDefault(); e.stopPropagation(); go(d) }
            }
            return (
              <article
                key={p.title}
                className={`row pcard${front ? ' is-front' : ''}`}
                style={{ '--d': d, '--ad': ad, zIndex: 10 - ad } as CSSProperties}
                data-hidden={ad > 2 || undefined}
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${n}: ${p.title}`}
                aria-hidden={!front}
                inert={ad > 1}
                onClickCapture={onClickCapture}
              >
                <div className="pcard-body">
                  <header>
                    <h3>{p.url ? <a href={p.url} tabIndex={front ? 0 : -1} {...ext}>{p.title}</a> : p.title}</h3>
                    <span className="when">{p.when}</span>
                  </header>
                  <p className="summary">{p.summary}</p>
                  {p.bullets && (
                    <ul>
                      {p.bullets.map(b => <li key={b}>{b}</li>)}
                    </ul>
                  )}
                  <p className="meta">
                    {p.stack && <span>{p.stack.join(' · ')}</span>}
                    {p.url && <a href={p.url} tabIndex={front ? 0 : -1} {...ext}>{p.urlLabel ?? 'link'}</a>}
                    {p.githubUrl && <a href={p.githubUrl} tabIndex={front ? 0 : -1} {...ext}>github</a>}
                  </p>
                </div>
                <div className="pcard-media">
                  {p.video ? (
                    <LoopVideo src={p.video} label={`${p.title} demo`} active={front} />
                  ) : (
                    <div className="clip clip-placeholder" aria-hidden="true">
                      <span>demo coming soon</span>
                    </div>
                  )}
                </div>
              </article>
            )
          })}
        </div>

        <div className="carousel-nav">
          <button type="button" className="carousel-arrow prev" onClick={() => go(-1)} aria-label="Previous project">←</button>
          <div className="carousel-dots" role="tablist" aria-label="Choose project">
            {projects.map((p, i) => (
              <button
                key={p.title}
                type="button"
                role="tab"
                aria-selected={i === active}
                aria-label={p.title}
                className={i === active ? 'on' : ''}
                onClick={() => setActive(i)}
              />
            ))}
          </div>
          <button type="button" className="carousel-arrow next" onClick={() => go(1)} aria-label="Next project">→</button>
        </div>
        <p className="carousel-count" aria-live="polite">{active + 1} / {n} · {projects[active].title}</p>
      </section>
    </>
  )
}
