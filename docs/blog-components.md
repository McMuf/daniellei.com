# Blog components spec: calls tracker, debt chart, Spillover clip

This is the handoff for the interactive parts of the November 2026 double issue on daniellei.com
("Ragebaiting the Market" and "Reflection & Conviction"). It describes what to build and how it
should look, so it can be built or checked from scratch. A working implementation ships with
this file (see "Files"). Treat this spec as the source of truth where the two disagree.

## Ground rules

- **Never change the essay text.** The posts are Daniel's writing. Components get placed between
  paragraphs; the words don't change. The calls tracker shows each call's text exactly as written
  in the post.
- **Look like the rest of the site.** Nothing should look like it was dropped in from a dashboard
  template.
  - Font: `var(--font)` (Geist), weight 300 for body text, 500 for emphasis. **No monospace**, no
    uppercase labels, no letter-spacing tricks.
  - Colours: only the existing variables: `--bg` black, `--text`, `--muted`, `--line`,
    `--accent` (#35e6ae). The one exception is a red for a missed call (#ff6b6b).
  - Secondary text uses the same treatment as `.row .when` and `.row .meta` on the list pages:
    `color: var(--muted); font-size: 0.88rem`.
  - **No boxes or cards.** No bordered panels, pill badges, or background fills. Separate things
    with spacing, the way the experience/projects/blog rows do.
  - **No decorative lines.** No dashed, dotted, or hatched lines, no divider rules, no progress
    bars. The only line in a chart is the one that carries meaning (the call's threshold), drawn
    solid and faint.
  - Interactive controls follow the top nav: muted text that turns `--text` when active, with a
    1px `--accent` underline.
  - Motion is subtle and respects `prefers-reduced-motion`.
- **Real data only.** Every number traces to a named source shown in the caption. Any figure that
  comes from arithmetic is marked "≈".

## Setup: MDX posts

The site is Vite + React (React 19, react-router). Posts in `src/posts/` were `.md`, rendered by
react-markdown. Posts that embed components are now `.mdx`.

- Use `@mdx-js/rollup` as a pre-enforced Vite plugin with `include: /\.mdx$/`.
  - Remark plugins: `remark-frontmatter`, `remark-mdx-frontmatter`, `remark-gfm`.
  - Rehype plugin: `rehype-slug`.
  - Keep the include as a regex. The plugin strips `?query` from ids, so `?raw` imports of `.mdx`
    files would get compiled.
- `src/lib/posts.ts` loads both kinds of post:
  - `.md` files: raw import plus the existing frontmatter parser, as before.
  - `.mdx` files: eager module import. Read `default` (the component) and `frontmatter` (the
    metadata).
- `Post.tsx` renders `.md` posts with react-markdown, as before. It renders `.mdx` posts as
  `<Component components={...} />`, passing in `CallsTracker`, `BorrowedDollars` and `Clip`, so
  posts can use these components without importing them.
- The table of contents for `.mdx` posts is built from the rendered `h2[id]` elements after mount.
  `rehype-slug` gives them the same ids as `.md` posts.
- Older `.md` posts must render exactly as before.

## 1. Calls tracker: `<CallsTracker post="<slug>" />`

**Placement:** in "Ragebaiting the Market", under "Some of my calls on the record", after the
"So, here is some of my predictions…" paragraph. It replaces the numbered list there; the call
text is identical.

**Purpose:** a public scorecard for Daniel's predictions. It works as his track record and gives
readers a reason to come back.

### Data

Calls live in `src/data/calls.ts`, which is the source of truth for every call ever made on the
blog.

- Every call has:
  - `id`
  - `post`: slug of the post the call was made in
  - `made`: YYYY-MM-DD the post went up
  - `deadline`: YYYY-MM-DD, inclusive
  - `deadlineNote`: optional, e.g. "est."
  - `text`: verbatim from the post
  - `rule`: one line saying how the call gets graded
- `kind: 'nasdaq-below'` calls also have `threshold` and `recordDate`. They are graded
  automatically.
- `kind: 'manual'` calls also have `status`, plus `resolvedOn` and `evidence {label, url}` once
  resolved. Daniel sets these by hand.
- Once a post is live, a call's text, deadline and threshold are never edited.

Current calls (made 2026-11-30):

| # | Call (verbatim) | Deadline | Kind | Rule |
|---|---|---|---|---|
| 1 | Nasdaq Composite falls at least 20 percent below its record high on October 6 until March 31, 2027 (below about 22,080). | 2027-03-31 | nasdaq-below, threshold 22,080 | Hit if any daily close is at or below 22,080 by Mar 31, 2027. |
| 2 | At least one of the large banks from North America officially implements some way of connecting customer AI assistants to their bank account by the end of 2027, rather than just banning it. | 2027-12-31 | manual | Hit when a major US or Canadian bank officially launches a sanctioned way for customer AI agents to access accounts. |
| 3 | Defense/cybersecurity/sovereign ai startups make up a larger proportion of YC Winter 2027 batch than Fall 2026 batch. | 2027-03-31 (est.) | manual | Graded from YC's company directory once the Winter 2027 batch is listed. |

### Grading (`src/lib/calls.ts`, pure functions)

- **Hit:** a daily close on or after `made` and on or before `deadline` is ≤ `threshold`. Record
  the date of the first such close.
  - Closes before `made` never count, because the call wasn't on record yet.
  - Grade on daily closes only, never on intraday prices.
- **Miss:** the deadline has passed and closes through the deadline date are in, with no hit.
- **Pending:** anything else. If the deadline has passed but the data hasn't arrived, the call
  stays pending.
- A deadline ends at 23:59 New York time on the deadline date.
- "Days left" is the ceiling of the time remaining in days, never negative.

Sanity cases that must hold:

| Case | Result |
|---|---|
| Close of 21,900 on 2026-11-27, before the call | Ignored; the call stays pending |
| Close of exactly 22,080 on 2027-01-15 | Hit, on 2027-01-15 |
| Deadline passed, data includes 2027-03-31, no close at or below the threshold | Miss |
| Days left at noon on 2026-11-30 | 122 |

### Live data: `GET /api/nasdaq` (Vercel Function, `api/nasdaq.ts`)

- Response:
  `{ source: 'yahoo'|'fred', asOf: ISO, last: number, lastIsClose: boolean, closes: [{d, c}] }`.
  `closes` holds daily closes from 2026-09-01 on.
- Primary source: Yahoo Finance chart endpoint for `^IXIC` (`range=1y&interval=1d`). It needs no
  key; send a User-Agent header.
  - Convert timestamps to dates in the exchange's time zone.
  - While the market is open, leave today's bar out of `closes`, because it's a running price,
    not a close. `last` can still be the live price.
- Fallback: FRED series `NASDAQCOM`, using the `FRED_API_KEY` environment variable in Vercel.
- Cache with `Cache-Control: public, s-maxage=600, stale-while-revalidate=3600`. If both sources
  fail, return a 502 with `{error}` and `no-store`.
- In `vercel.json`, the SPA rewrite must leave `/api/*` alone: `"source": "/((?!api/).*)"`.
- In `vite dev`, a small middleware serves the same handler via `ssrLoadModule`.

### Layout and visuals

The tracker has no container. It is a list of rows, like the blog index.

- **Top line,** muted at 0.88rem: "3 pending · 0 hit · 0 miss · graded in public, misses stay on
  the record".
- **Each call is a row** with 22px vertical padding:
  - Header: the call text in normal body text on the left. On the right, the status word in
    lowercase, styled like `.row .when`: muted for pending, `--accent` for hit, red for miss. It
    is text only, with no badge, dot or pill.
  - Meta line, muted at 0.88rem: "nov 30, 2026 → mar 31, 2027", then "123 days left" or
    "resolved <date>".
  - Rule line in the same muted style.
- **The Nasdaq call also gets a live reading,** with no box around it.
  - A stats row that wraps on small screens. Each stat is a muted 0.82rem label with the value
    below it:
    - "nasdaq composite, last close" (or "live" while the market is open). The value is shown at
      1.5rem, weight 500.
    - "from the oct 6 record (27,xxx)" with a % change. The record is the highest close on or
      before Oct 6 in the data.
    - "still to fall to 22,080" with a %, or "below the line" once the level is under it.
    - "lowest close since the call". This stat only appears once there is a close after the call
      was made.
  - A chart:
    - The x-axis runs from Sep 1 to the deadline, so the empty space on the right is the time the
      call has left.
    - The price is a 1.5px line in `--text`.
    - The threshold is a solid 1px `--accent` line at 45% opacity, labelled "22,080, where the
      call hits" in accent at the right.
    - Axis labels: "sep 1" bottom-left and "mar 31" bottom-right, muted 12px Geist.
    - The latest point is a small accent dot.
    - Nothing else: no record line, no call-made line, no gridlines, no hatching.
    - Draw the SVG at its real pixel width (ResizeObserver) so text stays 12px on phones.
  - **Hover or touch:** the nearest day gets a small dot, and the first stat's label and value
    switch to that day's date and close. Leaving the chart restores them.
  - A source line, muted at 0.82rem: "as of nov 27, 1:00 pm est · yahoo finance · graded on daily
    closes".
- **States:**
  - Loading: "loading the live nasdaq reading…".
  - Error: "live reading unavailable right now. the call still stands." The rest of the call
    still shows.
- Refresh the data every 5 minutes while the tab is visible.

## 2. Debt chart: `<BorrowedDollars />`

**Placement:** in "Ragebaiting the Market", in the Nvidia section, after the paragraph that ends
"…Oracle is already one notch above junk and raised another $20 billion in debt."

**Argument it carries:** Nvidia's revenue is other people's capex, and that capex is increasingly
borrowed.

**Data:** FactSet Insight, "Hyperscalers tap external financing as AI capex outruns cash flow".

- Incremental annual debt as a share of capex for Alphabet, Amazon, Meta, Microsoft and Oracle:
  9% in FY2024 and 32% over the twelve months to mid-2026.
- Aggregate capex of about $490B over the twelve months to May 2026.
- The "≈ $157B of new debt" figure is 32% × $490B.
- Source URL: https://insight.factset.com/hyperscalers-tap-external-financing-as-ai-capex-outruns-cash-flow

**Visual:** a 10×10 grid of `$` characters in Geist.

- Borrowed dollars are `--accent`; the rest are a very dark green-grey (#26332e).
- Borrowed dollars fill from the bottom row up, left to right, like a waterline: 9 means most of
  the bottom row, and 32 means three full rows plus two.
- To the right (stacked below on screens under 640px):
  - The big figure, e.g. "$32" at 3rem, weight 500, with the `$` in accent.
  - "of every $100 of capex was borrowed ($ new debt)", with that `$` in accent.
  - A muted note for each period:
    - FY2024: "almost all of it paid for with cash the business threw off"
    - mid-2026: "≈ $157B of new debt against ≈ $490B of capex over twelve months"
- Caption: "**Fig. 1.** Of every $100 that Alphabet, Amazon, Meta, Microsoft and Oracle spend on
  capex, the part funded by new debt: fiscal 2024 against the twelve months to mid-2026. Source:
  FactSet." The caption is muted at 0.88rem; "Fig. 1." is in `--text`, weight 500.

**Interaction:**

- A text toggle above the grid, "fy2024 | mid-2026", styled like the top nav.
- The first time the figure is 60% in view, it starts on FY2024 and switches to mid-2026 after
  0.9s, then stops.
- When switching, only the cells that change flip, one after another starting from the old
  waterline (18ms apart, 260ms colour transition).
- No glow or shadow.
- Use `aria-label` and `role="img"` for the grid, plus a polite live region for the number.

## 3. Spillover clip: `<Clip n={1} src="/videos/spillover-claim.mp4" label="…">caption</Clip>`

**Placement:** in "Reflection & Conviction", after the paragraph that ends "…the code is on
GitHub."

**What it shows:** writing a claim on Spillover. Pick the market and direction, say what would
prove you wrong, then a glimpse of the scoreboard.

- Nothing has been graded on Spillover yet (first grades come in December 2026), so the clip must
  not claim to show grading.

**Source:** cut from the existing `public/videos/spillover.mp4`:

- 0:20–0:39 (the claim form) plus 0:45.3–0:48.2 (the scoreboard).
- Native 720p, 30fps, H.264 at `-preset veryfast -crf 24`, no audio, `+faststart`. That comes to
  about 0.5 MB.

**Behaviour:** use the existing `LoopVideo` component (muted, looping, lazy-loaded, pauses
offscreen and for reduced motion). It is an MP4, not a GIF, which keeps it about 10× smaller.

**Caption:** "**Fig. 1.** Writing a claim on Spillover: pick the market and the direction, say
what would prove you wrong, and it gets frozen until the market grades it."

## Files

- `api/nasdaq.ts`: live data endpoint
- `src/data/calls.ts`: every call, verbatim
- `src/lib/calls.ts`: grading and date helpers (pure functions)
- `src/components/CallsTracker.tsx`, `BorrowedDollars.tsx`, `Clip.tsx`
- `src/lib/posts.ts`, `src/pages/Post.tsx`: `.mdx` support
- `src/App.css`: the "post figures" and "calls on the record" sections at the end
- `src/posts/2026-11-ragebaiting-the-market.mdx`, `2026-11-reflection-and-conviction.mdx`
- `public/videos/spillover-claim.mp4`
- `vite.config.ts`, `vercel.json`, `package.json` (adds `@mdx-js/rollup`, `remark-frontmatter`,
  `remark-mdx-frontmatter`, `@types/mdx`, `@types/node`)

## Done when

- [ ] `npm run build` passes, and the older `.md` posts look exactly as before.
- [ ] Both new posts render, their table of contents lists the `##` sections, and the essay text
      matches Daniel's final versions word for word.
- [ ] Nothing in the new components uses monospace, uppercase labels, borders, boxes, or
      dashed/dotted/hatched lines.
- [ ] After deploy, `/api/nasdaq` returns real closes. The tracker shows the live level, and the
      grading cases above hold.
- [ ] With `/api/nasdaq` failing, the tracker shows the error line and still lists all three
      calls.
- [ ] Desktop (1280px) and phone (390px) both read well: the stats wrap, chart labels stay
      legible, and the dollar grid stacks above the text.
- [ ] `FRED_API_KEY` is set in Vercel for the fallback.

## Resolving a call later

Edit its entry in `src/data/calls.ts`: set `status` to `'hit'` or `'miss'`, set `resolvedOn`, and
add `evidence: { label, url }`. Don't touch the text, deadline or threshold. The Nasdaq call
resolves itself.

## More figures (`src/components/PostFigures.tsx`)

Available in any `.mdx` post without importing. Every figure takes `n` for its "Fig. n." number.

| Component | What it shows | Data |
|---|---|---|
| `<HeadlineTape />` | Nasdaq line with the fall's headlines pinned to their dates; hover a row to light its dot | `src/data/market-2026-11.json` |
| `<FromHigh />` | Bars: how far each name sits below its 52-week high close | same snapshot |
| `<GfsTrade />` | GFS closes with the buy, the ≈$46 sale level and the Nov 5 close | same snapshot |
| `<RightThenWiped />` | Hypothetical $100 through +439% then −67% | Hedgeweek, Dave Manuel (≈ arithmetic) |
| `<KeyLadder />` | RSA key sizes, bar length = bits, with status | PostQuantum |
| `<ToScale />` | Area-true squares: Cohere pledge vs Anthropic IPO | PM of Canada, TechRepublic |
| `<TradersVsMarket />` | Barber & Odean 11.4% vs 17.9% | Barber & Odean |
| `<PullQuote>…</PullQuote>` | Repeats one sentence from the post, larger. Never new words. | — |
| `<PreTrade />` | Clickable version of the pre-trade questions | — |
| `<EmailContrast />` | The two cold-email lines side by side | — |

`market-2026-11.json` is a frozen snapshot of Yahoo Finance daily closes as of Nov 27, 2026, so the
figures don't move after publication. Unlike the calls tracker, they never refetch.
