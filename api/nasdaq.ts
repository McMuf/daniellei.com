// GET /api/nasdaq — daily closes of the Nasdaq Composite (^IXIC) since September 2026, plus the
// latest print. Feeds the "calls on the record" tracker in blog posts.
//
// Sources, in order:
//   1. Yahoo Finance's public chart endpoint (no key; includes today's intraday level)
//   2. FRED series NASDAQCOM (official daily close; needs FRED_API_KEY in Vercel env vars)
// Responses are cached at the edge for 10 minutes so a busy post makes ~6 upstream calls an hour.

export type Close = { d: string; c: number } // d = YYYY-MM-DD (exchange date), c = close

export type NasdaqPayload = {
  source: 'yahoo' | 'fred'
  asOf: string // ISO time of the latest print
  last: number // latest level (intraday on Yahoo while the market is open)
  lastIsClose: boolean
  closes: Close[]
}

const FROM = '2026-09-01'

async function fromYahoo(): Promise<NasdaqPayload> {
  const url = 'https://query1.finance.yahoo.com/v8/finance/chart/%5EIXIC?range=1y&interval=1d'
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (daniellei.com calls tracker)' } })
  if (!res.ok) throw new Error(`yahoo ${res.status}`)
  const json = await res.json()
  const r = json?.chart?.result?.[0]
  const ts: number[] = r?.timestamp ?? []
  const cl: (number | null)[] = r?.indicators?.quote?.[0]?.close ?? []
  const tz: string = r?.meta?.exchangeTimezoneName ?? 'America/New_York'
  const tradingPeriod = r?.meta?.currentTradingPeriod?.regular
  const nowS = Date.now() / 1000
  const open = Boolean(tradingPeriod && nowS >= tradingPeriod.start && nowS < tradingPeriod.end)
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
  const closes: Close[] = []
  ts.forEach((t, i) => {
    const c = cl[i]
    if (c == null || !Number.isFinite(c)) return
    // While the market is open today's bar is a running price, not a close: never grade on it.
    if (open && t >= tradingPeriod.start) return
    const d = day.format(new Date(t * 1000))
    if (d >= FROM) closes.push({ d, c: Math.round(c * 100) / 100 })
  })
  if (closes.length === 0) throw new Error('yahoo: no data')
  const last = Number(r?.meta?.regularMarketPrice) || closes[closes.length - 1].c
  const lastTime = Number(r?.meta?.regularMarketTime) || ts[ts.length - 1]
  return { source: 'yahoo', asOf: new Date(lastTime * 1000).toISOString(), last, lastIsClose: !open, closes }
}

async function fromFred(): Promise<NasdaqPayload> {
  const key = process.env.FRED_API_KEY
  if (!key) throw new Error('fred: no FRED_API_KEY')
  const url = `https://api.stlouisfed.org/fred/series/observations?series_id=NASDAQCOM&observation_start=${FROM}&file_type=json&api_key=${key}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`fred ${res.status}`)
  const json = await res.json()
  const closes: Close[] = (json.observations ?? [])
    .filter((o: { value: string }) => o.value !== '.')
    .map((o: { date: string; value: string }) => ({ d: o.date, c: Number(o.value) }))
  if (closes.length === 0) throw new Error('fred: no data')
  const lastClose = closes[closes.length - 1]
  return { source: 'fred', asOf: `${lastClose.d}T21:00:00Z`, last: lastClose.c, lastIsClose: true, closes }
}

export async function loadNasdaq(): Promise<NasdaqPayload> {
  const errors: string[] = []
  for (const source of [fromYahoo, fromFred]) {
    try {
      return await source()
    } catch (e) {
      errors.push(String(e))
    }
  }
  throw new Error(errors.join('; '))
}

export async function GET(): Promise<Response> {
  try {
    const payload = await loadNasdaq()
    return Response.json(payload, {
      headers: { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=3600' },
    })
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502, headers: { 'Cache-Control': 'no-store' } })
  }
}
