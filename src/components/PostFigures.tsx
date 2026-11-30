import { useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import market from '../data/market-2026-11.json'

// Figures for blog posts, in the site's language: Geist, muted captions, accent green, no boxes,
// no gridlines. Every number comes from a named source; arithmetic is marked "≈".
// See docs/blog-components.md for the rules.

type Point = [string, number]
const SERIES = market.series as unknown as Record<string, Point[]>

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const day = (d: string) => {
  const [, m, dd] = d.split('-').map(Number)
  return `${MONTHS[m - 1]} ${dd}`
}
const num = (n: number, digits = 2) =>
  n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })
const signed = (n: number, digits = 1) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(digits)}%`
const t = (d: string) => Date.parse(`${d}T00:00:00Z`)

function Caption({ n, children }: { n?: number; children: ReactNode }) {
  return (
    <figcaption>
      {n != null && <span className="fig-n">Fig. {n}.</span>} {children}
    </figcaption>
  )
}

// Draw in real pixels so 12px labels stay 12px on phones.
function useWidth(fallback = 640) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(fallback)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width) || fallback))
    ro.observe(el)
    return () => ro.disconnect()
  }, [fallback])
  return [ref, w] as const
}

// Plays once when the figure scrolls into view (instantly for reduced motion).
function useSeen<T extends Element>(threshold = 0.4) {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return setSeen(true)
    const obs = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setSeen(true); obs.disconnect() }
    }, { threshold })
    obs.observe(el)
    return () => obs.disconnect()
  }, [threshold])
  return [ref, seen] as const
}

// ---------- line chart with pinned dates ----------

type Mark = { d: string; n?: string | number; label?: string; below?: boolean }

function SeriesChart({ data, marks = [], level, active, prefix = '', label, onActive }: {
  data: Point[]
  marks?: Mark[]
  level?: { v: number; label: string }
  active?: string | null
  prefix?: string
  label: string
  onActive?: (d: string | null) => void
}) {
  const [wrap, W] = useWidth()
  const [hover, setHover] = useState<Point | null>(null)
  const H = W < 480 ? 150 : 180
  const P = { l: 4, r: 4, t: 22, b: 22 }
  const vals = data.map(p => p[1]).concat(level ? [level.v] : [])
  const lo = Math.min(...vals) * 0.97
  const hi = Math.max(...vals) * 1.02
  const x0 = t(data[0][0])
  const x1 = t(data[data.length - 1][0])
  const X = (d: string) => P.l + ((t(d) - x0) / (x1 - x0)) * (W - P.l - P.r)
  const Y = (v: number) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b)
  const at = (d: string) => data.find(p => p[0] === d)
  const path = data.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join('')
  const last = data[data.length - 1]
  const shown = hover ?? (active ? at(active) ?? null : null) ?? last

  function move(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    let best = data[0]
    for (const p of data) if (Math.abs(X(p[0]) - px) < Math.abs(X(best[0]) - px)) best = p
    setHover(best)
    const near = marks.find(m => Math.abs(X(m.d) - X(best[0])) < 8)
    onActive?.(near ? near.d : null)
  }

  return (
    <div ref={wrap} className="sc">
      <p className="sc-read">
        <span>{day(shown[0])}</span> {prefix}{num(shown[1])}
      </p>
      <svg
        className="sc-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={label}
        onPointerMove={move}
        onPointerLeave={() => { setHover(null); onActive?.(null) }}
      >
        {level && (
          <>
            <line x1={P.l} x2={W - P.r} y1={Y(level.v)} y2={Y(level.v)} className="sc-level" />
            <text x={W - P.r} y={Y(level.v) - 5} textAnchor="end" className="sc-label sc-label-accent">{level.label}</text>
          </>
        )}
        <path d={path} className="sc-path" />
        {marks.map((m, i) => {
          const p = at(m.d)
          if (!p) return null
          const on = active === m.d
          const x = X(m.d)
          const anchor = x > W - 60 ? 'end' : x < 60 ? 'start' : 'middle'
          // Marks a few pixels apart would collide, so every other close one labels below its dot.
          const prev = marks[i - 1]
          const below = m.below ?? (prev ? Math.abs(X(prev.d) - x) < 18 : false)
          return (
            <g key={m.d} className={`sc-mark${on ? ' on' : ''}`}>
              <circle cx={x} cy={Y(p[1])} r={on ? 4.6 : 3.2} />
              {(m.n != null || m.label) && (
                <text x={x} y={Y(p[1]) + (below ? 17 : -9)} textAnchor={anchor} className="sc-label sc-mark-label">
                  {m.n ?? m.label}
                </text>
              )}
            </g>
          )
        })}
        {hover && <circle cx={X(hover[0])} cy={Y(hover[1])} r="3" className="sc-hover" />}
        <text x={P.l} y={H - 5} className="sc-label">{day(data[0][0])}</text>
        <text x={W - P.r} y={H - 5} textAnchor="end" className="sc-label">{day(last[0])}</text>
      </svg>
    </div>
  )
}

const dayMove = (key: string, d: string) => {
  const s = SERIES[key]
  const i = s.findIndex(p => p[0] === d)
  return i > 0 ? (s[i][1] / s[i - 1][1] - 1) * 100 : null
}

// ---------- the fall's headlines, pinned to the Nasdaq ----------

const HEADLINES = [
  { d: '2026-10-06', text: 'Nasdaq Composite closes at its record high' },
  { d: '2026-10-29', text: 'Ottawa pledges up to $1.6B for Cohere' },
  { d: '2026-11-05', text: 'Democrats win Congress; AI stocks dumped' },
  { d: '2026-11-12', text: 'Jensen Huang resigns as Nvidia CEO' },
  { d: '2026-11-13', text: 'FAA halts every U.S. departure for nearly five hours' },
  { d: '2026-11-18', text: 'Market digests Nvidia’s record $115.8B quarter' },
  { d: '2026-11-19', text: 'Anthropic’s $81.3B IPO, the largest ever' },
]

export function HeadlineTape({ n }: { n?: number }) {
  const [active, setActive] = useState<string | null>(null)
  const data = SERIES.IXIC
  return (
    <figure className="fig ht">
      <SeriesChart
        data={data}
        marks={HEADLINES.map((h, i) => ({ d: h.d, n: i + 1 }))}
        active={active}
        onActive={setActive}
        label="Nasdaq Composite daily closes from July to November 2026, with seven headlines pinned to their dates"
      />
      <ol className="ht-list">
        {HEADLINES.map((h, i) => {
          const nq = dayMove('IXIC', h.d)
          const nv = dayMove('NVDA', h.d)
          return (
            <li
              key={h.d}
              className={active === h.d ? 'on' : ''}
              tabIndex={0}
              onPointerEnter={() => setActive(h.d)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(h.d)}
              onBlur={() => setActive(null)}
            >
              <span className="ht-n">{i + 1}</span>
              <span className="ht-date">{day(h.d)}</span>
              <span className="ht-text">{h.text}</span>
              <span className="ht-moves">
                nasdaq <b className={nq! < 0 ? 'dn' : 'up'}>{signed(nq!)}</b> · nvidia <b className={nv! < 0 ? 'dn' : 'up'}>{signed(nv!)}</b>
              </span>
            </li>
          )
        })}
      </ol>
      <Caption n={n}>
        The fall’s headlines, pinned to the Nasdaq Composite, with how the index and Nvidia closed that day. Nvidia
        reported after the close on Nov 17, so its row is the next session. Source: Yahoo Finance daily closes.
      </Caption>
    </figure>
  )
}

// ---------- your trade ----------

export function GfsTrade({ n }: { n?: number }) {
  return (
    <figure className="fig">
      <SeriesChart
        data={SERIES.GFS}
        prefix="$"
        marks={[{ d: '2026-08-24', label: 'bought' }, { d: '2026-11-05', label: 'nov 5', below: true }]}
        level={{ v: 46, label: 'sold ≈ $46 in october' }}
        label="GlobalFoundries daily closes from July to November 2026: bought August 24 at $45.95, sold at about $46 in October, $36.36 on November 5"
      />
      <Caption n={n}>
        GlobalFoundries, July to November: bought at $45.95 on Aug 24, sold at about $46 in October, and $36.36 on
        Nov 5. Source: Yahoo Finance daily closes.
      </Caption>
    </figure>
  )
}

// ---------- horizontal bars ----------

type Bar = { label: string; value: number; note?: string; accent?: boolean }

function HBars({ bars, format, max }: { bars: Bar[]; format: (v: number) => string; max?: number }) {
  const [ref, seen] = useSeen<HTMLDivElement>()
  const top = max ?? Math.max(...bars.map(b => Math.abs(b.value)))
  return (
    <div className="hb" ref={ref} role="list">
      {bars.map((b, i) => (
        <div className={`hb-row${b.accent ? ' accent' : ''}`} key={b.label} role="listitem">
          <span className="hb-label">
            {b.label}
            {b.note && <span className="hb-note"> {b.note}</span>}
          </span>
          <span className="hb-track">
            <span
              className="hb-bar"
              style={{ width: seen ? `${(Math.abs(b.value) / top) * 100}%` : 0, transitionDelay: `${i * 70}ms` } as CSSProperties}
            />
            <span className="hb-val">{format(b.value)}</span>
          </span>
        </div>
      ))}
    </div>
  )
}

export function FromHigh({ n }: { n?: number }) {
  const bars = market.fromHigh
    .map(f => ({
      label: f.name,
      value: (f.last / f.high - 1) * 100,
      note: `high ${day(f.highDate)}`,
      accent: f.name === 'Nvidia',
    }))
    .sort((a, b) => a.value - b.value)
  return (
    <figure className="fig">
      <HBars bars={bars} format={v => signed(v)} max={100} />
      <Caption n={n}>
        How far each closed on Nov 27 below its highest close of the past year. The bar runs from 0 to −100%.
        Source: Yahoo Finance daily closes.
      </Caption>
    </figure>
  )
}

export function TradersVsMarket({ n }: { n?: number }) {
  return (
    <figure className="fig">
      <HBars
        format={v => `${v.toFixed(1)}%`}
        bars={[
          { label: 'the market', value: 17.9 },
          { label: 'households that traded most', value: 11.4, accent: true },
        ]}
      />
      <Caption n={n}>
        Average annual return, 1991–96, across 66,465 accounts at a discount broker. Source:{' '}
        <a href="https://faculty.haas.berkeley.edu/odean/Papers%20current%20versions/Individual_Investor_Performance_Final.pdf">
          Barber &amp; Odean, “Trading Is Hazardous to Your Wealth”
        </a>.
      </Caption>
    </figure>
  )
}

// ---------- the leverage path ----------

export function RightThenWiped({ n }: { n?: number }) {
  const [ref, seen] = useSeen<HTMLDivElement>()
  const steps = [
    { label: 'start', value: 100, note: '' },
    { label: 'by june', value: 539, note: '+439%' },
    { label: 'a month later', value: 178, note: '−67%', approx: true },
  ]
  return (
    <figure className="fig">
      <div className="steps" ref={ref} role="img" aria-label="A hypothetical $100 grows to $539 by June, then falls to about $178 a month later">
        {steps.map((s, i) => (
          <div className="step" key={s.label}>
            <span className="step-val">{s.approx ? '≈ ' : ''}${s.value}</span>
            <span className="step-col">
              <span
                className={`step-bar${i === 2 ? ' accent' : ''}`}
                style={{ height: seen ? `${(s.value / 539) * 100}%` : 0, transitionDelay: `${i * 220}ms` }}
              />
            </span>
            <span className="step-label">{s.label}{s.note && <b> {s.note}</b>}</span>
          </div>
        ))}
      </div>
      <Caption n={n}>
        A hypothetical $100 in Situational Awareness: up 439% by June, then down 67% in a month (≈ arithmetic on the
        reported moves). Sources: <a href="https://www.davemanuel.com/2026/11/17/the-rise-and-fall-of-situational-awareness/">Dave Manuel</a>,{' '}
        <a href="https://hedgeweek.com/news/aschenbrenner-plots-situational-awareness-relaunch">Hedgeweek</a>.
      </Caption>
    </figure>
  )
}

// ---------- key sizes ----------

export function KeyLadder({ n }: { n?: number }) {
  const [ref, seen] = useSeen<HTMLDivElement>()
  const keys = [
    { bits: 896, status: 'broken', note: 'factored with Claude and GPUs, Sep 2026', cls: 'miss' },
    { bits: 1024, status: 'at risk', note: 'now in reach for anyone with a fleet of GPUs; still in old systems', cls: 'warn' },
    { bits: 2048, status: 'holding', note: 'what online banking uses; ≈ 35 billion times the work by one estimate', cls: 'hold' },
  ]
  return (
    <figure className="fig">
      <div className="keys" ref={ref}>
        {keys.map((k, i) => (
          <div className="key" key={k.bits}>
            <div className="key-head">
              <span className="key-name">RSA-{k.bits}</span>
              <span className={`key-status ${k.cls}`}>{k.status}</span>
            </div>
            <span className="key-track">
              <span className={`key-bar ${k.cls}`} style={{ width: seen ? `${(k.bits / 2048) * 100}%` : 0, transitionDelay: `${i * 120}ms` }} />
            </span>
            <p className="key-note">{k.note}</p>
          </div>
        ))}
      </div>
      <Caption n={n}>
        Bar length is key size in bits. Source:{' '}
        <a href="https://postquantum.com/security-pqc/rsa-896-factored-claude-gpus/">PostQuantum</a>.
      </Caption>
    </figure>
  )
}

// ---------- to-scale comparison ----------

export function ToScale({ n }: { n?: number }) {
  const items = [
    { label: 'Anthropic’s IPO', sub: 'raised Nov 19', value: 81.3 },
    { label: 'Ottawa’s Cohere pledge', sub: 'up to, Oct 29', value: 1.6, accent: true },
  ]
  const big = 200
  return (
    <figure className="fig">
      <div className="scale" role="img" aria-label="Squares drawn to scale: Ottawa's $1.6 billion Cohere pledge is about 2% of Anthropic's $81.3 billion IPO">
        {items.map(it => {
          const side = Math.max(6, big * Math.sqrt(it.value / items[0].value))
          return (
            <div className="scale-item" key={it.label}>
              <span className={`scale-sq${it.accent ? ' accent' : ''}`} style={{ width: side, height: side }} />
              <span className="scale-val">${it.value}B</span>
              <span className="scale-label">{it.label}<br /><span>{it.sub}</span></span>
            </div>
          )
        })}
      </div>
      <Caption n={n}>
        Areas to scale: the pledge is ≈ 2% of the IPO. Sources:{' '}
        <a href="https://www.pm.gc.ca/en/node/54489">Prime Minister of Canada</a>,{' '}
        <a href="https://www.techrepublic.com/article/news-anthropic-ipo-nasdaq-trading-debut/">TechRepublic</a>.
      </Caption>
    </figure>
  )
}

// ---------- text devices ----------

export function PullQuote({ children }: { children: ReactNode }) {
  return <blockquote className="pq">{children}</blockquote>
}

const FEELINGS = ['calm', 'bored', 'fomo', 'chasing a loss'] as const

export function PreTrade() {
  const qs = [
    'My thesis fits in two sentences.',
    'I know the catalyst, and roughly when.',
    'I know the level or event that proves me wrong.',
    'I know how I get out.',
  ]
  const [done, setDone] = useState<boolean[]>(qs.map(() => false))
  const [feel, setFeel] = useState<(typeof FEELINGS)[number] | null>(null)
  const all = done.every(Boolean)
  const verdict =
    feel && feel !== 'calm' ? 'close the app.'
      : all && feel === 'calm' ? 'fine. write it down, then place it.'
        : 'not yet.'
  return (
    <div className="pt" aria-label="Pre-trade checklist">
      <p className="pt-title">before the trade</p>
      <ul className="pt-list">
        {qs.map((q, i) => (
          <li key={q}>
            <button
              type="button"
              role="checkbox"
              aria-checked={done[i]}
              className={done[i] ? 'on' : ''}
              onClick={() => setDone(d => d.map((v, j) => (j === i ? !v : v)))}
            >
              <span className="pt-box" aria-hidden="true">
                {done[i] && (
                  <svg viewBox="0 0 12 12" width="11" height="11"><path d="M2.5 6.3l2.3 2.3 4.7-5" fill="none" stroke="#000" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
                )}
              </span>
              {q}
            </button>
          </li>
        ))}
      </ul>
      <div className="pt-feel">
        <span>right now I feel</span>
        <div className="toggle" role="radiogroup" aria-label="How I feel">
          {FEELINGS.map(f => (
            <button key={f} type="button" role="radio" aria-checked={feel === f} className={feel === f ? 'on' : ''} onClick={() => setFeel(f)}>
              {f}
            </button>
          ))}
        </div>
      </div>
      <p className={`pt-verdict${verdict === 'close the app.' ? ' stop' : verdict.startsWith('fine') ? ' go' : ''}`} aria-live="polite">
        {verdict}
      </p>
    </div>
  )
}

export function EmailContrast() {
  return (
    <div className="ec">
      <div>
        <p className="ec-head go">gets an answer</p>
        <p className="ec-line">“This is something I built that is applicable to your product”</p>
      </div>
      <div>
        <p className="ec-head">gets filed away</p>
        <p className="ec-line muted">“Are there any jobs?”</p>
      </div>
    </div>
  )
}
