import type { MDXContent } from 'mdx/types'
import { parseFrontmatter } from './frontmatter'

export type Post = {
  slug: string
  title: string
  date: string
  sector?: string
  summary?: string
  tags?: string[]
  content: string // raw markdown for .md posts; empty for .mdx posts
  Component?: MDXContent // compiled .mdx posts, which can embed live components
}

// Eagerly load every post at build time. Files starting with "_" (e.g. _template.md) are treated
// as authoring templates, not posts. .md posts are rendered with react-markdown; .mdx posts are
// compiled by @mdx-js/rollup and can use the components passed in Post.tsx (charts, trackers).
const mdModules = import.meta.glob('/src/posts/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const mdxModules = import.meta.glob('/src/posts/*.mdx', { eager: true }) as Record<
  string,
  { default: MDXContent; frontmatter?: Record<string, unknown> }
>

const fileName = (path: string) => path.split('/').pop()!
const isTemplate = (path: string) => fileName(path).startsWith('_')
const slugFromPath = (path: string) => fileName(path).replace(/\.mdx?$/, '')

function fromData(path: string, data: Record<string, unknown>, rest: Pick<Post, 'content' | 'Component'>): Post {
  return {
    slug: (data.slug as string) || slugFromPath(path),
    title: (data.title as string) || 'untitled',
    date: String(data.date ?? ''),
    sector: data.sector as string | undefined,
    summary: data.summary as string | undefined,
    tags: data.tags as string[] | undefined,
    ...rest,
  }
}

export const posts: Post[] = [
  ...Object.entries(mdModules)
    .filter(([path]) => !isTemplate(path))
    .map(([path, raw]) => {
      const { data, content } = parseFrontmatter(raw)
      return fromData(path, data, { content })
    }),
  ...Object.entries(mdxModules)
    .filter(([path]) => !isTemplate(path))
    .map(([path, mod]) => fromData(path, mod.frontmatter ?? {}, { content: '', Component: mod.default })),
].sort((a, b) => (a.date < b.date ? 1 : -1))

export function getPost(slug: string) {
  return posts.find(p => p.slug === slug)
}
