import type { Call, CallStatus, NasdaqCall } from '../data/calls'

export type Close = { d: string; c: number }

export type NasdaqPayload = {
  source: 'yahoo' | 'fred'
  asOf: string
  last: number
  lastIsClose: boolean
  closes: Close[]
}

export type Grade = {
  status: CallStatus
  on?: string // date it resolved
  detail?: string
}

const DAY = 86_400_000

// Deadlines are inclusive and judged on New York trading days, so a deadline ends at 23:59 ET
// (04:59 UTC the next day in winter; close enough to call it 05:00Z).
export function deadlineEnd(deadline: string) {
  return new Date(Date.parse(`${deadline}T00:00:00Z`) + DAY + 5 * 3_600_000)
}

export function daysLeft(deadline: string, now = new Date()) {
  return Math.max(0, Math.ceil((deadlineEnd(deadline).getTime() - now.getTime()) / DAY))
}

export function elapsed(made: string, deadline: string, now = new Date()) {
  const start = Date.parse(`${made}T00:00:00Z`)
  const end = deadlineEnd(deadline).getTime()
  return Math.min(1, Math.max(0, (now.getTime() - start) / (end - start)))
}

export function gradeNasdaq(call: NasdaqCall, closes: Close[], now = new Date()): Grade {
  const window = closes.filter(x => x.d >= call.made && x.d <= call.deadline)
  const hit = window.find(x => x.c <= call.threshold)
  if (hit) return { status: 'hit', on: hit.d, detail: `closed at ${fmt(hit.c)} on ${hit.d}` }
  const lastDay = closes.length ? closes[closes.length - 1].d : ''
  if (now > deadlineEnd(call.deadline) && lastDay >= call.deadline) {
    return { status: 'miss', on: call.deadline }
  }
  return { status: 'pending' }
}

export function grade(call: Call, nasdaq: NasdaqPayload | null, now = new Date()): Grade {
  if (call.kind === 'manual') return { status: call.status, on: call.resolvedOn }
  if (!nasdaq) return { status: 'pending' }
  return gradeNasdaq(call, nasdaq.closes, now)
}

// The record the call is measured against: the highest close up to and including its date.
export function recordClose(closes: Close[], recordDate: string) {
  let best: Close | undefined
  for (const x of closes) if (x.d <= recordDate && (!best || x.c > best.c)) best = x
  return best
}

export function lowestSince(closes: Close[], from: string) {
  let low: Close | undefined
  for (const x of closes) if (x.d >= from && (!low || x.c < low.c)) low = x
  return low
}

export const fmt = (n: number, digits = 0) =>
  n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })

export const pct = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n * 100).toFixed(1)}%`

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
export function shortDate(d: string) {
  const [y, m, day] = d.split('-').map(Number)
  return `${MONTHS[m - 1]} ${day}, ${y}`
}
