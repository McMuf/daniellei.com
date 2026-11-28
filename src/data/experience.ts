export type Job = {
  company: string
  role: string
  url?: string
  period: string
  summary?: string
  bullets?: string[]
}

// most recent first
export const jobs: Job[] = [
  {
    company: 'Marble Investments',
    role: 'software engineer',
    url: 'https://www.marbleinvestments.ca/',
    period: 'Sep 2026 – present',
    summary: 'I build tools that help a $2M investment fund’s analysts spot the news and companies that matter for the stocks they cover.',
  },
  {
    company: '@dandoesdev_',
    role: 'content creator',
    url: 'https://www.instagram.com/dandoesdev_/',
    period: 'Aug 2026 – present',
    summary: 'Short videos about studying CS and finance, with gym and humour mixed in. 1M+ views so far.',
  },
  {
    company: 'UW Excel',
    role: 'tech & finance associate',
    period: '2026 – present',
    summary: 'Keep the books and the tech running for a finance and technology club at Waterloo.',
  },
  {
    company: 'vsHacks',
    role: 'hackathon chair',
    url: 'https://vshacks.com/',
    period: '2025 – present',
    summary: 'Run a virtual hackathon: two editions, 400+ hackers, $7,000+ in prizes.',
  },
  {
    company: 'Conceptus Foundation',
    role: 'co-founder & president',
    url: 'https://conceptusfoundation.org/',
    period: 'Sep 2024 – present',
    summary: 'Started a nonprofit that teaches kids coding and science, now run by 20+ volunteers.',
  },
  {
    company: 'Soundr',
    role: 'president & lead developer',
    period: '2026',
    summary: 'Co-founded a small consumer health startup and ran the business side. First sales within two weeks of launch.',
  },
]

export type Program = {
  org: string
  role: string
  url?: string
  period: string
  summary: string
}

export const programs: Program[] = [
  {
    org: 'Susquehanna International Group (SIG)',
    role: 'Virtual Discovery Program',
    url: 'https://sig.com/',
    period: '2026',
    summary: 'Picked for SIG’s intro program on quant trading, market making and making decisions under uncertainty.',
  },
]
