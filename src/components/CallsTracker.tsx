import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { calls as allCalls, type Call, type NasdaqCall } from '../data/calls'
import {
  daysLeft, fmt, grade, lowestSince, pct, recordClose, shortDate,
  type Close, type Grade, type NasdaqPayload,
} from '../lib/calls'

type Live = { state: 'loading' } | { state: 'error' } | { state: 'ok'; data: NasdaqPayload }

function useNasdaq(enabled: boolean): Live {
  const [live, setLive] = useState<Live>({ state: 'loading' })
  useEffect(() => {
    if (!enabled) return
    let stop = false
    const load = () =>
      fetch('/api/nasdaq')
        .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((data: NasdaqPayload) => { if (!stop) setLive({ state: 'ok', data }) })
        .catch(() => { if (!stop) setLive(prev => (prev.state === 'ok' ? prev : { state: 'error' })) })
    load()
    // Refresh every 5 minutes while the tab is visible (the endpoint is cached for 10).
    const id = setInterval(() => { if (document.visibilityState === 'visible') load() }, 5 * 60_000)
    return () => { stop = true; clearInterval(id) }
  }, [enabled])
  return live
}


export default function CallsTracker({ post }: { post?: string }) {
  const calls = useMemo(() => allCalls.filter(c => !post || c.post === post), [post])
  const needsLive = calls.some(c => c.kind === 'nasdaq-below')
  const live = useNasdaq(needsLive)
  const data = live.state === 'ok' ? live.data : null
  const now = new Date()
  const grades = calls.map(c => grade(c, data, now))
  const tally = (s: Grade['status']) => grades.filter(g => g.status === s).length

  return (
    <section className="calls" aria-label="Calls on the record">
      <p className="calls-tally">
        {tally('pending')} pending · {tally('hit')} hit · {tally('miss')} miss · graded in public, misses stay on the record
      </p>
      <ol className="calls-list">
        {calls.map((c, i) => (
          <CallRow key={c.id} call={c} grade={grades[i]} live={live} now={now} />
        ))}
      </ol>
    </section>
  )
}

function CallRow({ call, grade: g, live, now }: { call: Call; grade: Grade; live: Live; now: Date }) {
  const resolved = g.status !== 'pending'
  const left = daysLeft(call.deadline, now)
  return (
    <li className={`call ${g.status}`}>
      <header>
        <p className="call-text">{call.text}</p>
        <span className={`call-status ${g.status}`}>{g.status}</span>
      </header>
      <div className="call-meta">
        <span>
          {shortDate(call.made)} → {shortDate(call.deadline)}
          {call.deadlineNote ? ` (${call.deadlineNote})` : ''}
        </span>
        <span>{resolved ? `resolved ${g.on ? shortDate(g.on) : ''}` : `${left} day${left === 1 ? '' : 's'} left`}</span>
      </div>
      <p className="call-rule">{call.rule}</p>
      {call.kind === 'nasdaq-below' && <NasdaqPanel call={call} live={live} />}
    </li>
  )
}

function NasdaqPanel({ call, live }: { call: NasdaqCall; live: Live }) {
  const [hover, setHover] = useState<Close | null>(null)
  if (live.state !== 'ok') {
    return (
      <div className="nq nq-empty">
        {live.state === 'loading' ? 'loading the live nasdaq reading…' : 'live reading unavailable right now. the call still stands.'}
      </div>
    )
  }
  const { data } = live
  const record = recordClose(data.closes, call.recordDate)
  const recordLevel = record?.c ?? call.threshold / 0.8
  const low = lowestSince(data.closes, call.made)
  const below = data.last <= call.threshold
  const readout = hover ?? { d: data.asOf.slice(0, 10), c: data.last }

  return (
    <div className="nq">
      <dl className="nq-stats">
        <div>
          <dt>{hover ? shortDate(hover.d) : `nasdaq composite, ${data.lastIsClose ? 'last close' : 'live'}`}</dt>
          <dd className="nq-big">{fmt(readout.c, 2)}</dd>
        </div>
        <div>
          <dt>from the oct 6 record ({fmt(recordLevel)})</dt>
          <dd>{pct(readout.c / recordLevel - 1)}</dd>
        </div>
        <div>
          <dt>still to fall to {fmt(call.threshold)}</dt>
          <dd>{below ? 'below the line' : pct(call.threshold / data.last - 1)}</dd>
        </div>
        {low && (
          <div>
            <dt>lowest close since the call</dt>
            <dd>{fmt(low.c)} on {shortDate(low.d).replace(/, \d+$/, '')}</dd>
          </div>
        )}
      </dl>
      <Spark call={call} closes={data.closes} last={data.last} onHover={setHover} />
      <p className="nq-source">
        as of {new Date(data.asOf).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York', timeZoneName: 'short' }).toLowerCase()}
        {' · '}{data.source === 'yahoo' ? 'yahoo finance' : 'fred'} · graded on daily closes
      </p>
    </div>
  )
}

const PAD = { l: 4, r: 4, t: 18, b: 22 }

// Draw in real pixels (1 svg unit = 1 css px) so labels stay readable on phones.
function useWidth(fallback: number) {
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

function Spark({ call, closes, last, onHover }: {
  call: NasdaqCall; closes: Close[]; last: number; onHover: (c: Close | null) => void
}) {
  const [cross, setCross] = useState<Close | null>(null)
  const [wrap, W] = useWidth(640)
  const H = W < 480 ? 140 : 160
  const t = (d: string) => Date.parse(`${d}T00:00:00Z`)
  const x0 = t(closes[0].d)
  const x1 = t(call.deadline)
  const lo = Math.min(call.threshold, ...closes.map(c => c.c)) * 0.985
  const hi = Math.max(...closes.map(c => c.c)) * 1.01
  const X = (d: string) => PAD.l + ((t(d) - x0) / (x1 - x0)) * (W - PAD.l - PAD.r)
  const Y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b)

  const path = closes.map((c, i) => `${i ? 'L' : 'M'}${X(c.d).toFixed(1)},${Y(c.c).toFixed(1)}`).join('')
  const lastPt = closes[closes.length - 1]
  const today = X(lastPt.d)

  function move(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    let best = closes[0]
    for (const c of closes) if (Math.abs(X(c.d) - px) < Math.abs(X(best.d) - px)) best = c
    onHover(px > today + 6 ? null : best)
    setCross(px > today + 6 ? null : best)
  }
  return (
    <div ref={wrap}>
    <svg
      className="nq-spark"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Nasdaq Composite daily closes since ${closes[0].d}, against the ${fmt(call.threshold)} line the call needs by ${call.deadline}`}
      onPointerMove={move}
      onPointerLeave={() => { onHover(null); setCross(null) }}
    >
      <line x1={PAD.l} x2={W - PAD.r} y1={Y(call.threshold)} y2={Y(call.threshold)} className="nq-line" />
      <text x={W - PAD.r} y={Y(call.threshold) - 5} className="nq-label nq-label-accent" textAnchor="end">
        {fmt(call.threshold)}, where the call hits
      </text>
      <text x={W - PAD.r} y={H - 5} className="nq-label" textAnchor="end">{shortDate(call.deadline).replace(/, \d+$/, '')}</text>
      <text x={PAD.l} y={H - 5} className="nq-label">{shortDate(closes[0].d).replace(/, \d+$/, '')}</text>
      <path d={path} className="nq-path" />
      <circle cx={today} cy={Y(last)} r="3.2" className="nq-dot" />
      {cross && (
        <g className="nq-cross">
          <circle cx={X(cross.d)} cy={Y(cross.c)} r="3" />
        </g>
      )}
    </svg>
    </div>
  )
}
