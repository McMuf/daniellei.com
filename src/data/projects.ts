export type Project = {
  title: string
  when: string // "year · role/context"
  summary: string
  bullets?: string[]
  stack?: string[]
  url?: string
  urlLabel?: string
  githubUrl?: string
  // Looping clip shown on the project's card. Put the file in public/videos/
  // and reference it as '/videos/<name>.mp4'.
  video?: string
}

// most recent or most notable first
export const projects: Project[] = [
  {
    title: 'Spillover',
    when: '2026 · creator',
    summary: 'A public scoreboard for market calls. Write down what you think a headline will do to a stock, it gets locked in with a timestamp, and real market data grades you.',
    stack: ['Python', 'React'],
    url: 'https://mcmuf.github.io/Spillover',
    urlLabel: 'live site',
    githubUrl: 'https://github.com/McMuf/Spillover',
    video: '/videos/spillover.mp4',
  },
  {
    title: 'Cospray',
    when: '2026 · Hack the North winner',
    summary: 'Multiplayer AR graffiti. Paint on a real wall with your phone, and anyone who walks by later sees it right where you left it. Won Best Mobile Experience at Hack the North 2026.',
    stack: ['React Native', 'Swift', 'Kotlin'],
    githubUrl: 'https://github.com/McMuf/htn26',
  },
  {
    title: 'OSS Pulse',
    when: '2026 · solo',
    summary: 'Checks whether a company’s open-source activity on GitHub says anything about where its stock is headed.',
    stack: ['Python', 'Next.js'],
    url: 'https://oss-pulse-five.vercel.app/',
    urlLabel: 'live site',
    githubUrl: 'https://github.com/McMuf/OSS-Pulse',
  },
  {
    title: 'Ballify',
    when: '2026 · solo',
    summary: 'NBA players and teams tracked like stocks, with live prices, odds and fan sentiment.',
    stack: ['Python', 'Next.js'],
    url: 'https://ballify-lovat.vercel.app',
    urlLabel: 'live site',
    githubUrl: 'https://github.com/McMuf/ballify-app',
  },
  {
    title: 'Markowitz Stock Optimizer',
    when: '2026 · solo',
    summary: 'Finds the best mix of stocks for a chosen level of risk, then tests it against simpler strategies.',
    stack: ['Python'],
    githubUrl: 'https://github.com/McMuf/markowitzportoptimizer',
  },
  {
    title: 'Stock pitch portfolio',
    when: '2025 – 2026 · equity research',
    summary: 'Research reports pitching stocks like Applied Materials and Micron, each with a price target and the story behind it.',
    stack: ['Excel'],
  },
  {
    title: 'AsciiStarMine',
    when: '2026 · solo',
    summary: 'A mining survival game drawn entirely in text. Hit your quotas, deal with rival factions and figure out the strange ore.',
    stack: ['JavaScript', 'Vite'],
    url: 'https://asciistarmine.vercel.app',
    urlLabel: 'play',
    githubUrl: 'https://github.com/McMuf/asciistarmine',
  },
]
