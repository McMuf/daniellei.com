// Every public call made on the blog. A call is never edited after its post goes up: fix a typo
// in a new commit if you must, but never move a deadline or a threshold. Resolve manual calls by
// setting `status` and adding `evidence`.

export type CallStatus = 'pending' | 'hit' | 'miss'

type Base = {
  id: string
  post: string // slug of the post the call was made in
  made: string // YYYY-MM-DD the post went up
  deadline: string // YYYY-MM-DD, inclusive
  deadlineNote?: string // shown when the deadline is an estimate
  text: string // verbatim from the post
  rule: string // how it gets graded, in one line
}

export type NasdaqCall = Base & {
  kind: 'nasdaq-below'
  threshold: number
  recordDate: string
}

export type ManualCall = Base & {
  kind: 'manual'
  status: CallStatus
  resolvedOn?: string
  evidence?: { label: string; url: string }
}

export type Call = NasdaqCall | ManualCall

export const calls: Call[] = [
  {
    id: 'nasdaq-bear-2027q1',
    post: '2026-11-ragebaiting-the-market',
    kind: 'nasdaq-below',
    made: '2026-11-30',
    deadline: '2027-03-31',
    threshold: 22080,
    recordDate: '2026-10-06',
    text: 'Nasdaq Composite falls at least 20 percent below its record high on October 6 until March 31, 2027 (below about 22,080).',
    rule: 'Hit if any daily close is at or below 22,080 by Mar 31, 2027.',
  },
  {
    id: 'bank-agent-access-2027',
    post: '2026-11-ragebaiting-the-market',
    kind: 'manual',
    status: 'pending',
    made: '2026-11-30',
    deadline: '2027-12-31',
    text: 'At least one of the large banks from North America officially implements some way of connecting customer AI assistants to their bank account by the end of 2027, rather than just banning it.',
    rule: 'Hit when a major US or Canadian bank officially launches a sanctioned way for customer AI agents to access accounts.',
  },
  {
    id: 'yc-w27-defense-share',
    post: '2026-11-ragebaiting-the-market',
    kind: 'manual',
    status: 'pending',
    made: '2026-11-30',
    deadline: '2027-03-31',
    deadlineNote: 'est.',
    text: 'Defense/cybersecurity/sovereign ai startups make up a larger proportion of YC Winter 2027 batch than Fall 2026 batch.',
    rule: "Graded from YC's company directory once the Winter 2027 batch is listed.",
  },
]
