import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import mdx from '@mdx-js/rollup'
import remarkFrontmatter from 'remark-frontmatter'
import remarkMdxFrontmatter from 'remark-mdx-frontmatter'
import remarkGfm from 'remark-gfm'
import rehypeSlug from 'rehype-slug'

// In production /api/* runs as Vercel Functions. In `vite dev` this serves the same handlers so
// the live widgets work locally too.
function devApi(): Plugin {
  return {
    name: 'dev-api',
    configureServer(server) {
      server.middlewares.use('/api/nasdaq', async (_req, res) => {
        const mod = await server.ssrLoadModule('/api/nasdaq.ts')
        const r: Response = await mod.GET()
        res.statusCode = r.status
        res.setHeader('Content-Type', 'application/json')
        res.end(await r.text())
      })
    },
  }
}

export default defineConfig({
  plugins: [
    // .mdx posts: frontmatter is exported as `frontmatter`, headings get the same ids as .md posts.
    {
      enforce: 'pre',
      ...mdx({
        include: /\.mdx$/,
        remarkPlugins: [remarkFrontmatter, remarkMdxFrontmatter, remarkGfm],
        rehypePlugins: [rehypeSlug],
      }),
    },
    react({ include: /\.(jsx|js|mdx|md|tsx|ts)$/ }),
    devApi(),
  ],
})
