import { useEffect, useRef, useState } from 'react'

// Of every $100 of hyperscaler capex, how many were borrowed. Source: FactSet Insight,
// "Hyperscalers tap external financing as AI capex outruns cash flow" (incremental annual debt as a
// share of capex for Alphabet, Amazon, Meta, Microsoft and Oracle: 9% in FY24, 32% LTM by mid-2026;
// aggregate capex ~$490bn LTM to May 2026).
const PERIODS = [
  { key: 'fy24', label: 'fy2024', borrowed: 9, note: 'almost all of it paid for with cash the business threw off' },
  { key: 'ltm26', label: 'mid-2026', borrowed: 32, note: '≈ $157B of new debt against ≈ $490B of capex over twelve months' },
] as const

type Key = (typeof PERIODS)[number]['key']

// Borrowed dollars pile up from the bottom row, like a waterline.
const ORDER = Array.from({ length: 100 }, (_, i) => {
  const row = 9 - Math.floor(i / 10)
  return row * 10 + (i % 10)
})
const RANK = new Map(ORDER.map((cell, i) => [cell, i]))

export default function BorrowedDollars({ n = 1 }: { n?: number }) {
  const [key, setKey] = useState<Key>('fy24')
  const [played, setPlayed] = useState(false)
  const ref = useRef<HTMLElement>(null)
  const period = PERIODS.find(p => p.key === key)!
  // Cells that change state flip one after another, starting from the old waterline.
  const prev = useRef(period.borrowed)
  const from = prev.current
  useEffect(() => { prev.current = period.borrowed }, [period.borrowed])

  // Plays FY24 → mid-2026 once, the first time the figure scrolls into view.
  useEffect(() => {
    const el = ref.current
    if (!el || played) return
    const obs = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      setPlayed(true)
      obs.disconnect()
      setTimeout(() => setKey('ltm26'), 900)
    }, { threshold: 0.6 })
    obs.observe(el)
    return () => obs.disconnect()
  }, [played])

  return (
    <figure className="fig bd" ref={ref}>
      <div className="toggle" role="tablist" aria-label="Period">
          {PERIODS.map(p => (
            <button
              key={p.key}
              role="tab"
              aria-selected={key === p.key}
              className={key === p.key ? 'on' : ''}
              onClick={() => { setPlayed(true); setKey(p.key) }}
            >
              {p.label}
            </button>
          ))}
      </div>

      <div className="bd-body">
        <div className="bd-grid" role="img" aria-label={`${period.borrowed} of every 100 dollars of capex borrowed in ${period.label}`}>
          {Array.from({ length: 100 }, (_, cell) => {
            const rank = RANK.get(cell)!
            const on = rank < period.borrowed
            return (
              <span
                key={cell}
                className={on ? 'on' : ''}
                style={{ transitionDelay: `${Math.max(0, period.borrowed > from ? rank - from : from - 1 - rank) * 18}ms` }}
              >
                $
              </span>
            )
          })}
        </div>

        <div className="bd-read">
          <div className="bd-num" aria-live="polite">
            <span className="bd-dollar">$</span>{period.borrowed}
          </div>
          <p className="bd-line">of every $100 of capex was borrowed (<span className="bd-dollar">$</span> new debt)</p>
          <p className="bd-note">{period.note}</p>
        </div>
      </div>

      <figcaption>
        <span className="fig-n">Fig. {n}.</span> Of every $100 that Alphabet, Amazon, Meta, Microsoft and Oracle spend on
        capex, the part funded by new debt: fiscal 2024 against the twelve months to mid-2026. Source:{' '}
        <a href="https://insight.factset.com/hyperscalers-tap-external-financing-as-ai-capex-outruns-cash-flow">FactSet</a>.
      </figcaption>
    </figure>
  )
}
