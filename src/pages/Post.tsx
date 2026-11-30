import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeSlug from 'rehype-slug'
import GithubSlugger from 'github-slugger'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import type { Components } from 'react-markdown'
import type { MDXComponents } from 'mdx/types'
import { getPost } from '../lib/posts'
import CallsTracker from '../components/CallsTracker'
import BorrowedDollars from '../components/BorrowedDollars'
import Clip from '../components/Clip'
import * as Figures from '../components/PostFigures'

function MathBlock({ tex }: { tex: string }) {
  const html = useMemo(() => katex.renderToString(tex, { throwOnError: false, displayMode: true }), [tex])
  return <div className="post-math" dangerouslySetInnerHTML={{ __html: html }} />
}

// ```math fenced blocks render as display LaTeX. Using a fence instead of
// remark-math keeps the "$" in dollar amounts from being parsed as math.
const markdownComponents: Components = {
  pre({ node, ...props }) {
    const code = node?.children[0]
    const cls = code?.type === 'element' ? code.properties.className : undefined
    if (code?.type === 'element' && Array.isArray(cls) && cls.includes('language-math')) {
      const tex = code.children.map(c => (c.type === 'text' ? c.value : '')).join('')
      return <MathBlock tex={tex} />
    }
    return <pre {...props} />
  },
}

// Components .mdx posts can use without importing them.
const mdxComponents: MDXComponents = {
  CallsTracker,
  BorrowedDollars,
  Clip,
  ...Figures,
  pre(props) {
    const child = props.children as { props?: { className?: string; children?: string } } | undefined
    if (child?.props?.className?.includes('language-math')) return <MathBlock tex={String(child.props.children ?? '')} />
    return <pre {...props} />
  },
}

type Heading = { id: string; text: string }

function extractHeadings(markdown: string) {
  const slugger = new GithubSlugger()
  const headings: Heading[] = []
  for (const line of markdown.split('\n')) {
    const m = line.match(/^##\s+(.*)$/)
    if (m) {
      const text = m[1].trim()
      headings.push({ id: slugger.slug(text), text })
    }
  }
  return headings
}

export default function Post() {
  const { slug } = useParams<{ slug: string }>()
  const post = slug ? getPost(slug) : undefined
  const articleRef = useRef<HTMLElement>(null)
  const mdHeadings = useMemo(() => (post && !post.Component ? extractHeadings(post.content) : []), [post])
  // .mdx posts: read the rendered h2s (rehype-slug gives them the same ids as .md posts).
  const [mdxHeadings, setMdxHeadings] = useState<Heading[]>([])
  useEffect(() => {
    if (!post?.Component || !articleRef.current) return setMdxHeadings([])
    const found = [...articleRef.current.querySelectorAll<HTMLHeadingElement>('.post-content h2[id]')]
    setMdxHeadings(found.map(h => ({ id: h.id, text: h.textContent ?? '' })))
  }, [post])
  const headings = post?.Component ? mdxHeadings : mdHeadings
  // ~230 words a minute, counted from the rendered text so .mdx posts work too.
  const [minutes, setMinutes] = useState<number | null>(null)
  useEffect(() => {
    const el = articleRef.current?.querySelector('.post-content')
    if (!el) return
    const words = (el.textContent ?? '').split(/\s+/).filter(Boolean).length
    setMinutes(Math.max(1, Math.round(words / 230)))
  }, [post])
  const [active, setActive] = useState(headings[0]?.id)

  useEffect(() => {
    if (!post || headings.length === 0) return
    const obs = new IntersectionObserver(
      entries => entries.forEach(e => { if (e.isIntersecting) setActive(e.target.id) }),
      { rootMargin: '-10% 0px -70% 0px' },
    )
    headings.forEach(h => {
      const el = document.getElementById(h.id)
      if (el) obs.observe(el)
    })
    return () => obs.disconnect()
  }, [post, headings])

  if (!post) {
    return (
      <div className="post-missing">
        <p>report not found.</p>
        <Link to="/blog" className="hlink">← back to blog</Link>
      </div>
    )
  }

  return (
    <div className="post">
      {headings.length > 0 && (
        <aside className="post-nav">
          <Link to="/blog" className="post-back">← back</Link>
          <nav>
            {headings.map(h => (
              <a key={h.id} href={`#${h.id}`} className={active === h.id ? 'active' : ''}>{h.text}</a>
            ))}
          </nav>
        </aside>
      )}
      <article className="post-body" ref={articleRef}>
        {headings.length === 0 && <Link to="/blog" className="post-back">← back</Link>}
        <h1>{post.title}</h1>
        <p className="post-meta">
          {post.date}{post.sector ? ` · [${post.sector}]` : ''}{minutes ? ` · ${minutes} min read` : ''}
        </p>
        {post.summary && <p className="post-sub">{post.summary}</p>}
        <div className="post-content">
          {post.Component ? (
            <post.Component components={mdxComponents} />
          ) : (
            <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSlug]} components={markdownComponents}>
              {post.content}
            </ReactMarkdown>
          )}
        </div>
      </article>
    </div>
  )
}
