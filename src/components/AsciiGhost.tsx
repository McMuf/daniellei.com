import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ResumeModal from './ResumeModal'

// Ambient ASCII ghost for the experience page.
//
// An original character: a floating purple wisp with a curled smoke flame on
// top, glowing mint slanted eyes, a fanged crescent grin and a tattered tail.
// It is painted once into a sprite canvas, then each frame the sprite is drawn
// (placed, rotated, squashed) onto a tiny offscreen canvas with one pixel per
// text cell, read back, and printed as glyphs picked by luminance.
//
// Sequence (runs once, fast and twitchy): a swirling gas portal opens on a
// heading and he twists out of it, jitters there for a moment, gets sucked
// back into a portal and drifts as a smoke trail to the next bit of text, in
// a random orientation each time. On the last perch he flickers, bursts into
// smoke and glyphs, the debris re-forms in the bottom-right corner, and from
// then on he floats there, darting around erratically.
//
// Easter egg: click him while he's visible and he bursts, then the resume
// opens in an overlay; he re-forms in the corner and keeps floating.

type V = { x: number; y: number }
type RGB = [number, number, number]
type Cell = { cx: number; cy: number; ch: string; r: number; g: number; b: number; a: number }
type Particle = { x: number; y: number; vx: number; vy: number; ch: string; c: RGB; life: number; max: number }
type ReformP = { sx: number; sy: number; tx: number; ty: number; ch: string; c: RGB; delay: number }
// smoke puff: either swirling around a portal center, or drifting freely
type Puff = { x: number; y: number; vx: number; vy: number; swirl: null | { cx: number; cy: number; ang: number; rad: number; w: number; vr: number }; life: number; max: number; c: RGB; big: boolean }
type Side = 'top' | 'bottom' | 'left' | 'right' | 'corner'
type Perch = { el: Element | null; side: Side; t: number; tilt: number; mirror: boolean; seed: number }
type Look = { sx: number; sy: number; sway: number; lift: number; shake: V }

const RAMP = ' .:-=+*#%@'
const STATIC = '!<>/\\[]{}=+*^~?#01'
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace'

const VIO_HI: RGB = [196, 168, 255]
const VIO: RGB = [138, 90, 230]
const VIO_LO: RGB = [96, 62, 176]
const MINT: RGB = [53, 230, 174]
const MINT_HI: RGB = [170, 255, 224]
const SMOKE: RGB[] = [VIO_LO, VIO_LO, VIO, VIO, VIO_HI, MINT]

const SPRITE_W = 300
const SPRITE_H = 340
const PIVOT_X = 0.5 // centered over the tail

// ---- timeline (faster and with more hops than Pikachu) ----
type SegName = 'wait' | 'in' | 'hold' | 'out' | 'drift' | 'flicker' | 'explode' | 'reform' | 'idle'
type Seg = { name: SegName; dur: number; hop: number }
const HOPS = 6
const SEGS: Seg[] = (() => {
  const s: Seg[] = [{ name: 'wait', dur: 0.4, hop: -1 }]
  for (let i = 0; i < HOPS; i++) {
    s.push({ name: 'in', dur: 0.32, hop: i }, { name: 'hold', dur: 0.8, hop: i })
    if (i < HOPS - 1) s.push({ name: 'out', dur: 0.24, hop: i }, { name: 'drift', dur: 0.16, hop: i })
  }
  s.push(
    { name: 'flicker', dur: 0.45, hop: HOPS - 1 },
    { name: 'explode', dur: 0.9, hop: -1 },
    { name: 'reform', dur: 1.3, hop: -1 },
    { name: 'idle', dur: Infinity, hop: -1 },
  )
  return s
})()
const EXPLODE_I = SEGS.findIndex(s => s.name === 'explode')
const EXPLODE_START = SEGS.slice(0, EXPLODE_I).reduce((a, s) => a + s.dur, 0)

function segAt(t: number) {
  let acc = 0
  for (let i = 0; i < SEGS.length; i++) {
    const s = SEGS[i]
    if (t < acc + s.dur) return { i, seg: s, local: t - acc, k: s.dur === Infinity ? 0 : (t - acc) / s.dur }
    acc += s.dur
  }
  return { i: SEGS.length - 1, seg: SEGS[SEGS.length - 1], local: 0, k: 0 }
}

// ---- helpers ----
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
const easeOut = (t: number) => { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t) }
const easeIn = (t: number) => { t = clamp(t, 0, 1); return t * t }
const easeInOut = (t: number) => { t = clamp(t, 0, 1); return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t) }
const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
function hash(x: number, y: number, z = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const pick = (s: string, r: number) => s[Math.floor(r * s.length) % s.length]
function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---- the character, painted once ----
function paintSprite(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = SPRITE_W
  c.height = SPRITE_H
  const g = c.getContext('2d')!
  const ellipse = (x: number, y: number, rx: number, ry: number, rot: number, fill: string) => {
    g.fillStyle = fill
    g.beginPath()
    g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2)
    g.fill()
  }

  // stubby wisp arms, behind the body
  ellipse(42, 196, 32, 15, -0.5, '#7c50d8')
  ellipse(258, 190, 32, 15, 0.5, '#7c50d8')

  // curled smoke flame on top
  g.fillStyle = '#9c70ee'
  g.beginPath()
  g.moveTo(122, 66)
  g.quadraticCurveTo(106, 22, 150, 12)
  g.quadraticCurveTo(198, 4, 190, 42)
  g.quadraticCurveTo(178, 26, 162, 34)
  g.quadraticCurveTo(148, 44, 170, 64)
  g.closePath()
  g.fill()

  // body with a tattered, curling tail
  const grad = g.createRadialGradient(118, 120, 10, 150, 175, 190)
  grad.addColorStop(0, '#c4a8ff')
  grad.addColorStop(0.45, '#8a5ae6')
  grad.addColorStop(1, '#5c3aaa')
  g.fillStyle = grad
  g.beginPath()
  g.moveTo(150, 50)
  g.bezierCurveTo(225, 50, 262, 110, 258, 180)
  g.bezierCurveTo(255, 232, 238, 262, 218, 280)
  g.quadraticCurveTo(232, 305, 264, 318)
  g.quadraticCurveTo(215, 324, 192, 292)
  g.quadraticCurveTo(178, 312, 165, 326)
  g.quadraticCurveTo(156, 300, 146, 288)
  g.quadraticCurveTo(130, 310, 112, 318)
  g.quadraticCurveTo(110, 296, 100, 282)
  g.quadraticCurveTo(82, 300, 62, 302)
  g.quadraticCurveTo(72, 280, 70, 262)
  g.bezierCurveTo(46, 230, 40, 190, 44, 160)
  g.bezierCurveTo(50, 92, 95, 50, 150, 50)
  g.closePath()
  g.fill()

  // sheen
  ellipse(106, 100, 26, 13, -0.6, 'rgba(236, 226, 255, 0.35)')

  // slanted glowing eyes
  const eye = (outer: V, inner: V, top: V, bottom: V, pupil: V) => {
    g.fillStyle = '#d9fff1'
    g.beginPath()
    g.moveTo(outer.x, outer.y)
    g.quadraticCurveTo(top.x, top.y, inner.x, inner.y)
    g.quadraticCurveTo(bottom.x, bottom.y, outer.x, outer.y)
    g.fill()
    ellipse(pupil.x, pupil.y, 9, 10, 0, '#22c98f')
    ellipse(pupil.x - 3, pupil.y - 4, 3, 3, 0, '#ffffff')
  }
  eye({ x: 80, y: 148 }, { x: 138, y: 166 }, { x: 112, y: 140 }, { x: 104, y: 186 }, { x: 122, y: 164 })
  eye({ x: 220, y: 148 }, { x: 162, y: 166 }, { x: 188, y: 140 }, { x: 196, y: 186 }, { x: 178, y: 164 })

  // crescent grin (dark, so it reads as a gap) with two little fangs
  g.fillStyle = '#160a22'
  g.beginPath()
  g.moveTo(96, 206)
  g.quadraticCurveTo(150, 270, 206, 202)
  g.quadraticCurveTo(150, 232, 96, 206)
  g.fill()
  g.fillStyle = '#f3ecff'
  g.beginPath()
  g.moveTo(118, 213); g.lineTo(134, 217); g.lineTo(127, 233); g.closePath()
  g.moveTo(166, 216); g.lineTo(182, 212); g.lineTo(173, 232); g.closePath()
  g.fill()
  return c
}

export default function AsciiGhost() {
  const ref = useRef<HTMLCanvasElement>(null)
  const [resumeOpen, setResumeOpen] = useState(false)
  const openRef = useRef(false)
  openRef.current = resumeOpen
  const closeResume = useCallback(() => setResumeOpen(false), [])

  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const off = document.createElement('canvas')
    const octx = off.getContext('2d', { willReadFrequently: true })
    if (!ctx || !octx) return

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const params = new URLSearchParams(window.location.search)
    const debugT = params.has('ghost_t') ? Number(params.get('ghost_t')) : null
    const rng = mulberry32(debugT !== null ? 11 : (Date.now() & 0xffffffff))
    const sprite = paintSprite()
    const aspect = SPRITE_W / SPRITE_H

    let W = 0, H = 0, cw = 3, chH = 5, fs = 4.6, cols = 0, rows = 0
    let bfs = 9, bcw = 5.4, bch = 9.7 // smoke glyph grid
    let Hp = 110, Hc = 180 // his height in px: perched / corner

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = window.innerWidth
      H = window.innerHeight
      canvas!.width = Math.round(W * dpr)
      canvas!.height = Math.round(H * dpr)
      canvas!.style.width = `${W}px`
      canvas!.style.height = `${H}px`
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
      const mobile = W < 640
      fs = mobile ? 4 : 4.6
      ctx!.font = `${fs}px ${MONO}`
      cw = Math.max(2.2, ctx!.measureText('M').width)
      chH = Math.round(fs * 1.08 * 10) / 10
      bfs = mobile ? 7 : 9
      ctx!.font = `${bfs}px ${MONO}`
      bcw = ctx!.measureText('M').width
      bch = Math.round(bfs * 1.08 * 10) / 10
      cols = Math.ceil(W / cw)
      rows = Math.ceil(H / chH)
      off.width = cols
      off.height = rows
      Hp = mobile ? 80 : clamp(H * 0.13, 95, 125)
      Hc = mobile ? clamp(H * 0.16, 100, 130) : clamp(H * 0.22, 150, 205)
    }
    resize()

    // ---- perch selection ----
    const used = new Set<Element>()
    const perches: Perch[] = []
    const corner: Perch = { el: null, side: 'corner', t: 0, tilt: 0, mirror: false, seed: 4.7 }

    function choosePerch(): Perch {
      const sel = 'main.site h1, main.site h2, main.site .page-sub, main.site .row h3, main.site .row .when'
      const vis = Array.from(document.querySelectorAll(sel)).filter(e => {
        const r = e.getBoundingClientRect()
        return r.width > 20 && r.top > 80 && r.bottom < H - 30 && !used.has(e)
      })
      const mirror = rng() < 0.5
      const seed = rng() * 10
      const tilt = (rng() - 0.5) * 0.6 // more askew than Pikachu
      if (!vis.length) return { el: null, side: 'top', t: rng(), tilt, mirror, seed }
      // prefer elements far from the previous perch so hops travel
      const prev = perches.length ? anchorOf(perches[perches.length - 1]).A : { x: W / 2, y: H / 2 }
      vis.sort((a, b) => {
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect()
        const da = Math.hypot(ra.left + ra.width / 2 - prev.x, ra.top - prev.y)
        const db = Math.hypot(rb.left + rb.width / 2 - prev.x, rb.top - prev.y)
        return db - da
      })
      const el = vis[Math.floor(rng() * Math.min(4, vis.length))]
      used.add(el)
      const r = el.getBoundingClientRect()
      const roll = rng()
      let side: Side = 'top'
      const roomL = r.left > Hp
      const roomR = W - r.right > Hp
      if (roll < 0.3 && (roomL || roomR)) side = roomR && (!roomL || rng() < 0.5) ? 'right' : 'left'
      else if (roll < 0.6 || r.top - Hp < 70) side = 'bottom'
      return { el, side, t: 0.15 + 0.7 * rng(), tilt, mirror, seed }
    }

    // where his tail goes, and which way is "up" for his body
    function anchorOf(p: Perch): { A: V; up: V } {
      if (p.side === 'corner') return { A: { x: W - Hc * aspect * 0.5 - 24, y: H - 14 }, up: { x: 0, y: -1 } }
      if (!p.el) return { A: { x: W * (0.15 + 0.7 * p.t), y: H * 0.6 }, up: { x: 0, y: -1 } }
      const r = p.el.getBoundingClientRect()
      const rot = (u: V): V => ({ x: u.x * Math.cos(p.tilt) - u.y * Math.sin(p.tilt), y: u.x * Math.sin(p.tilt) + u.y * Math.cos(p.tilt) })
      switch (p.side) {
        case 'bottom': return { A: { x: r.left + r.width * p.t, y: r.bottom - r.height * 0.15 }, up: rot({ x: 0, y: 1 }) }
        case 'left': return { A: { x: r.left - 2, y: r.top + r.height / 2 }, up: rot({ x: -1, y: 0 }) }
        case 'right': return { A: { x: r.right + 2, y: r.top + r.height / 2 }, up: rot({ x: 1, y: 0 }) }
        default: return { A: { x: r.left + r.width * p.t, y: r.top + r.height * 0.2 }, up: rot({ x: 0, y: -1 }) }
      }
    }

    // ---- frame transform: local sprite px (x right, y down, tail at 0,0) -> screen px ----
    let M = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }
    let curH = Hp, curW = Hp * aspect
    function place(perch: Perch, h: number, look: Look) {
      curH = h
      curW = h * aspect
      const { A, up: up0 } = anchorOf(perch)
      const cs = Math.cos(look.sway), sn = Math.sin(look.sway)
      const up = { x: up0.x * cs - up0.y * sn, y: up0.x * sn + up0.y * cs }
      const R0 = { x: -up.y, y: up.x }
      const R = perch.mirror ? { x: -R0.x, y: -R0.y } : R0
      M = {
        a: R.x * look.sx, b: R.y * look.sx,
        c: -up.x * look.sy, d: -up.y * look.sy,
        e: A.x + up0.x * look.lift + look.shake.x, f: A.y + up0.y * look.lift + look.shake.y,
      }
    }
    const toS = (x: number, y: number): V => ({ x: M.a * x + M.c * y + M.e, y: M.b * x + M.d * y + M.f })
    const imgS = (u: number, v: number) => toS((u - PIVOT_X) * curW, (v - 1) * curH)

    // ---- rasterize the sprite and read it back as glyph cells ----
    let bodyCenter: V = { x: 0, y: 0 }
    function rasterize(): Cell[] {
      octx!.setTransform(1, 0, 0, 1, 0, 0)
      octx!.clearRect(0, 0, cols, rows)
      octx!.imageSmoothingEnabled = true
      octx!.imageSmoothingQuality = 'high'
      octx!.setTransform(1 / cw, 0, 0, 1 / chH, 0, 0)
      octx!.transform(M.a, M.b, M.c, M.d, M.e, M.f)
      octx!.drawImage(sprite, -PIVOT_X * curW, -curH, curW, curH)

      bodyCenter = imgS(0.5, 0.5)
      const corners = [imgS(0, 0), imgS(1, 0), imgS(0, 1), imgS(1, 1)]
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (const p of corners) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y) }
      const c0 = clamp(Math.floor(x0 / cw) - 1, 0, cols - 1)
      const c1 = clamp(Math.ceil(x1 / cw) + 1, 0, cols - 1)
      const r0 = clamp(Math.floor(y0 / chH) - 1, 0, rows - 1)
      const r1 = clamp(Math.ceil(y1 / chH) + 1, 0, rows - 1)
      const w = c1 - c0 + 1, h = r1 - r0 + 1
      if (w <= 1 || h <= 1) return []
      const data = octx!.getImageData(c0, r0, w, h).data
      const out: Cell[] = []
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4
          const a = data[i + 3]
          if (a < 40) continue
          const r = data[i], g = data[i + 1], b = data[i + 2]
          const cx = c0 + x, cy = r0 + y
          const L = 0.3 * r + 0.59 * g + 0.11 * b
          if (L < 52) continue // the grin is a gap
          const Mx = 0.5 * L + 0.5 * Math.max(r, g, b)
          let v = Math.pow(clamp(((Mx - 55) / 200) * (a / 255), 0, 1), 0.8)
          v += (hash(cx, cy) - 0.5) * 0.1
          const idx = clamp(Math.floor(v * RAMP.length), 1, RAMP.length - 1)
          const boost = clamp(250 / Math.max(r, g, b, 1), 1, 1.6)
          out.push({ cx, cy, ch: RAMP[idx], r: Math.min(255, r * boost), g: Math.min(255, g * boost), b: Math.min(255, b * boost), a: 0.85 + 0.15 * (a / 255) })
        }
      }
      return out
    }

    // ---- cell effects ----
    function flicker(cells: Cell[], g: number, now: number): Cell[] {
      if (g <= 0) return cells
      const tick = Math.floor(now * 30)
      const out: Cell[] = []
      for (const c of cells) {
        const rowHit = hash(c.cy >> 1, tick) > 1 - 0.45 * g
        const shift = rowHit ? Math.round((hash(c.cy >> 1, tick, 3) - 0.5) * 16 * g) : 0
        let n: Cell = { ...c, cx: c.cx + shift }
        if (hash(c.cx, c.cy, tick) < 0.3 * g) n.ch = pick(STATIC, hash(c.cy, c.cx, tick))
        if (hash(c.cx, c.cy, tick + 1) < 0.2 * g) n = { ...n, r: MINT_HI[0], g: MINT_HI[1], b: MINT_HI[2] }
        if (hash(c.cx, c.cy, tick + 5) < 0.25 * g) continue // fades in and out like a ghost
        out.push(n)
        if (hash(c.cx, c.cy, tick + 2) < 0.35 * g) out.push({ ...c, cx: c.cx + 3, r: MINT[0], g: MINT[1], b: MINT[2], a: 0.4 * g })
        if (hash(c.cx, c.cy, tick + 4) < 0.25 * g) out.push({ ...c, cx: c.cx - 3, r: VIO_HI[0], g: VIO_HI[1], b: VIO_HI[2], a: 0.4 * g })
      }
      return out
    }

    // ---- debris, reform ----
    let particles: Particle[] = []
    let reformPs: ReformP[] = []
    let reformStart = 0
    function spawnExplosion(cells: Cell[]) {
      const S = curH
      for (const c of cells) {
        const x = c.cx * cw, y = c.cy * chH
        const dx = x - bodyCenter.x, dy = y - bodyCenter.y
        const d = Math.hypot(dx, dy) || 1
        const sp = (0.6 + rng() * 1.6) * S * (0.8 + d / S) * 1.4
        const ang = (rng() - 0.5) * 0.9
        const ux = dx / d, uy = dy / d
        const max = 0.7 + rng() * 0.8
        particles.push({
          x, y,
          vx: (ux * Math.cos(ang) - uy * Math.sin(ang)) * sp,
          vy: (ux * Math.sin(ang) + uy * Math.cos(ang)) * sp - rng() * 0.5 * S,
          ch: c.ch, c: [c.r, c.g, c.b], life: max, max,
        })
      }
    }
    function stepParticles(dt: number) {
      for (const p of particles) {
        p.vx *= 1 - 2 * dt
        p.vy = p.vy * (1 - 2 * dt) - 40 * dt // ghost debris floats up instead of falling
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.life -= dt
        if (rng() < dt * 10) p.ch = pick(STATIC + '~:.', rng())
      }
      particles = particles.filter(p => p.life > 0)
    }
    function beginReform(targets: Cell[], now: number) {
      reformStart = now
      reformPs = targets.map((c, i) => {
        const src = particles.length ? particles[i % particles.length] : null
        const sx = src ? src.x : rng() * W
        const sy = src ? src.y : rng() * H
        return { sx, sy, tx: c.cx * cw, ty: c.cy * chH, ch: c.ch, c: [c.r, c.g, c.b] as RGB, delay: rng() * 0.4 }
      })
      for (const p of particles) p.life = Math.min(p.life, 0.3)
    }

    // ---- gas: portals, trails, wisps ----
    let puffs: Puff[] = []
    const smokeColor = () => SMOKE[Math.floor(rng() * SMOKE.length)]
    function portal(c: V, r: number, mode: 'open' | 'close') {
      const dir = rng() < 0.5 ? 1 : -1
      for (let i = 0; i < 80; i++) {
        const max = mode === 'open' ? 0.45 + rng() * 0.4 : 0.35 + rng() * 0.3
        puffs.push({
          x: c.x, y: c.y, vx: 0, vy: 0,
          swirl: {
            cx: c.x, cy: c.y, ang: rng() * Math.PI * 2,
            rad: mode === 'open' ? r * (0.15 + rng() * 0.35) : r * (0.8 + rng() * 0.45),
            w: dir * (5 + rng() * 4),
            vr: mode === 'open' ? r * (0.9 + rng() * 0.6) : -r * (1.3 + rng() * 0.6),
          },
          life: max, max, c: smokeColor(), big: rng() < 0.35,
        })
      }
    }
    function trail(a: V, b: V) {
      const dx = b.x - a.x, dy = b.y - a.y
      const l = Math.hypot(dx, dy) || 1
      const n = { x: -dy / l, y: dx / l }
      const amp = Math.min(60, l * 0.12)
      for (let i = 0; i < 50; i++) {
        const s = rng()
        const wob = Math.sin(s * Math.PI * 3) * amp
        const max = 0.35 + rng() * 0.45
        puffs.push({
          x: a.x + dx * s + n.x * wob + (rng() - 0.5) * 12,
          y: a.y + dy * s + n.y * wob + (rng() - 0.5) * 12,
          vx: (rng() - 0.5) * 30, vy: -10 - rng() * 25, swirl: null,
          life: max, max, c: smokeColor(), big: rng() < 0.25,
        })
      }
    }
    function burst(c: V, r: number, n: number) {
      for (let i = 0; i < n; i++) {
        const ang = rng() * Math.PI * 2
        const sp = r * (1 + rng() * 2.2)
        const max = 0.6 + rng() * 0.7
        puffs.push({ x: c.x, y: c.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, swirl: null, life: max, max, c: smokeColor(), big: rng() < 0.4 })
      }
    }
    function wisp() {
      // little curls of smoke peeling off his tail
      const p = imgS(0.2 + rng() * 0.65, 0.82 + rng() * 0.14)
      const max = 0.6 + rng() * 0.6
      puffs.push({ x: p.x, y: p.y, vx: (rng() - 0.5) * 16, vy: -14 - rng() * 22, swirl: null, life: max, max, c: rng() < 0.85 ? VIO_LO : MINT, big: false })
    }
    function stepPuffs(dt: number) {
      for (const p of puffs) {
        const s = p.swirl
        if (s) {
          s.ang += s.w * dt
          s.rad = Math.max(0, s.rad + s.vr * dt)
          p.x = s.cx + Math.cos(s.ang) * s.rad
          p.y = s.cy + Math.sin(s.ang) * s.rad * 0.6
        } else {
          p.vx *= 1 - 1.4 * dt
          p.vy = p.vy * (1 - 1.4 * dt) - 14 * dt
          p.x += p.vx * dt
          p.y += p.vy * dt
        }
        p.life -= dt
      }
      puffs = puffs.filter(p => p.life > 0)
    }

    // ---- drawing ----
    const styleCache = new Map<number, string>()
    function style(r: number, g: number, b: number, a: number) {
      const ai = Math.round(clamp(a, 0, 1) * 31)
      const key = ((r >> 3) << 15) | ((g >> 3) << 10) | ((b >> 3) << 5) | ai
      let s = styleCache.get(key)
      if (!s) {
        s = `rgba(${(r >> 3) << 3},${(g >> 3) << 3},${(b >> 3) << 3},${(ai / 31).toFixed(3)})`
        styleCache.set(key, s)
      }
      return s
    }
    function drawCells(cells: Cell[], tint?: RGB) {
      let cur = ''
      for (const c of cells) {
        const s = tint ? style(tint[0], tint[1], tint[2], c.a) : style(c.r, c.g, c.b, c.a)
        if (s !== cur) { ctx!.fillStyle = s; cur = s }
        ctx!.fillText(c.ch, c.cx * cw, c.cy * chH)
      }
    }
    function drawPuffs() {
      if (!puffs.length) return
      ctx!.font = `${bfs}px ${MONO}`
      for (const p of puffs) {
        const f = p.life / p.max
        const ch = f > 0.65 ? (p.big ? (hash(p.x | 0, p.y | 0) > 0.5 ? 'O' : '@') : 'o') : f > 0.35 ? (p.big ? '*' : '~') : f > 0.15 ? ':' : '.'
        ctx!.fillStyle = style(p.c[0], p.c[1], p.c[2], Math.pow(f, 0.8) * 0.75)
        ctx!.fillText(ch, Math.round(p.x / bcw) * bcw, Math.round(p.y / bch) * bch)
      }
      ctx!.font = `${fs}px ${MONO}`
    }
    function drawShadow(lift: number) {
      const { A } = anchorOf(corner)
      const h = clamp(lift / (Hc * 0.25), 0, 1)
      const half = Hc * aspect * 0.28 * (1 - 0.35 * h)
      const cy = Math.round((A.y + 6) / chH)
      const n = Math.ceil((half * 2) / cw)
      for (let i = 0; i <= n; i++) {
        const e = 1 - Math.abs(i / n - 0.5) * 2
        ctx!.fillStyle = style(VIO[0], VIO[1], VIO[2], (0.1 + 0.2 * e) * (1 - 0.5 * h))
        ctx!.fillText(e > 0.5 ? '~' : '.', Math.round((A.x - half + i * cw) / cw) * cw, cy * chH)
      }
    }
    function drawParticles(now: number, explodeAt: number) {
      const flash = explodeAt >= 0 && now - explodeAt < 0.08
      for (const p of particles) {
        const t = 1 - p.life / p.max
        let c = mixc(p.c, VIO_LO, clamp(t * 1.4, 0, 1))
        let a = Math.pow(p.life / p.max, 0.7)
        if (flash) { c = MINT_HI; a = 1 }
        ctx!.fillStyle = style(c[0], c[1], c[2], a)
        ctx!.fillText(flash ? '@' : p.ch, Math.round(p.x / cw) * cw, Math.round(p.y / chH) * chH)
      }
    }
    function drawReform(now: number) {
      for (const p of reformPs) {
        const k = clamp((now - reformStart - p.delay) / 0.85, 0, 1)
        const e = easeInOut(k)
        // spiral in rather than fly straight
        const sw = (1 - e) * 2.2
        const dx = p.sx - p.tx, dy = p.sy - p.ty
        const x = p.tx + (dx * Math.cos(sw) - dy * Math.sin(sw)) * (1 - e) + (rng() - 0.5) * (1 - e) * 6
        const y = p.ty + (dx * Math.sin(sw) + dy * Math.cos(sw)) * (1 - e) + (rng() - 0.5) * (1 - e) * 6
        const c = mixc(MINT_HI, p.c, k)
        ctx!.fillStyle = style(c[0], c[1], c[2], 0.35 + 0.65 * k)
        ctx!.fillText(k < 0.85 ? pick(STATIC, rng()) : p.ch, Math.round(x / cw) * cw, Math.round(y / chH) * chH)
      }
    }

    // ---- main step ----
    let lastSeg = -1
    let tOff = 0 // timeline offset, so a click can jump straight to the explosion
    let curNow = 0
    let clickable = false
    let resumeAt = -1
    let lastCells: Cell[] = []
    let explodeAt = -1
    let idleStart = -1
    let nextWisp = 0
    // idle twitches: a quick dart to one side, or a burst of jitter
    let twKind: '' | 'dart' | 'jitter' = ''
    let twStart = 0
    let twDir: V = { x: 0, y: 0 }
    let nextTw = 0

    function centerOf(p: Perch, h = Hp): V {
      const { A, up } = anchorOf(p)
      return { x: A.x + up.x * h * 0.5, y: A.y + up.y * h * 0.5 }
    }
    const still = (): Look => ({ sx: 1, sy: 1, sway: 0, lift: 0, shake: { x: 0, y: 0 } })
    function idleLook(t: number): Look {
      return {
        sx: 1 - 0.015 * Math.sin(t * 3.3),
        sy: 1 + 0.03 * Math.sin(t * 3.3),
        sway: 0.07 * Math.sin(t * 1.6) + 0.03 * Math.sin(t * 4.1),
        lift: Hc * (0.06 + 0.05 * Math.sin(t * 2.2)),
        shake: { x: 0, y: 0 },
      }
    }

    function enter(seg: Seg, now: number) {
      if (seg.name === 'in') {
        if (!perches[seg.hop]) perches[seg.hop] = choosePerch()
        portal(centerOf(perches[seg.hop]), Hp * 0.55, 'open')
      } else if (seg.name === 'out') {
        portal(centerOf(perches[seg.hop]), Hp * 0.55, 'close')
      } else if (seg.name === 'drift') {
        perches[seg.hop + 1] = choosePerch()
        trail(centerOf(perches[seg.hop]), centerOf(perches[seg.hop + 1]))
      } else if (seg.name === 'explode') {
        explodeAt = now
        spawnExplosion(lastCells)
        burst(bodyCenter, curH * 0.6, 110)
        portal(bodyCenter, curH * 0.9, 'open')
      } else if (seg.name === 'reform') {
        // rasterize the corner pose once to get the target glyphs
        place(corner, Hc, idleLook(0))
        beginReform(rasterize(), now)
        portal(centerOf(corner, Hc), Hc * 0.6, 'close')
      } else if (seg.name === 'idle') {
        idleStart = now
        reformPs = []
        nextTw = now + 0.8 + rng() * 1.2
      }
    }

    function step(now: number, dt: number, draw: boolean) {
      curNow = now
      const { i, seg, k } = segAt(now - tOff)
      clickable = seg.name === 'hold' || seg.name === 'idle' || seg.name === 'flicker' || (seg.name === 'in' && k > 0.4) || (seg.name === 'out' && k < 0.5)
      if (resumeAt >= 0 && now > resumeAt) { resumeAt = -1; setResumeOpen(true) }
      if (i !== lastSeg) {
        for (let j = lastSeg + 1; j <= i; j++) enter(SEGS[j], now)
        lastSeg = i
      }

      let cells: Cell[] = []
      let perch: Perch | null = null
      let fx = 0
      let idleLift = 0
      if (seg.name === 'in' || seg.name === 'hold' || seg.name === 'out' || seg.name === 'flicker') perch = perches[seg.hop]
      if (seg.name === 'idle') perch = corner

      if (perch) {
        let look = still()
        const h = seg.name === 'idle' ? Hc : Hp
        if (seg.name === 'idle') {
          const it = now - idleStart
          look = idleLook(it)
          idleLift = look.lift
          if (!reduced && !twKind && now > nextTw) {
            twKind = rng() < 0.6 ? 'dart' : 'jitter'
            twStart = now
            const ang = Math.PI * (0.75 + rng() * 0.75) // left / up-left, away from the screen edge
            twDir = { x: Math.cos(ang), y: Math.sin(ang) }
            if (twKind === 'dart') burst(centerOf(corner, Hc), Hc * 0.12, 14)
          }
          if (twKind) {
            const dur = twKind === 'dart' ? 0.5 : 0.35
            const p = (now - twStart) / dur
            if (p >= 1) { twKind = ''; nextTw = now + 0.7 + rng() * 1.8 }
            else if (twKind === 'dart') {
              const mag = Hc * 0.3
              const o = p < 0.12 ? p / 0.12 : 1 - easeOut((p - 0.12) / 0.88)
              look.shake = { x: twDir.x * mag * o, y: twDir.y * mag * o }
              look.sway += twDir.x * 0.25 * o
              fx = 0.5 * (1 - p)
            } else {
              look.shake = { x: (rng() - 0.5) * 10, y: (rng() - 0.5) * 5 }
              fx = 0.25
            }
          }
        } else {
          // twitchy hovering while perched
          look.lift = Hp * (0.05 + 0.05 * Math.sin(now * 5 + perch.seed))
          look.sway = 0.12 * Math.sin(now * 5.3 + perch.seed) + 0.05 * Math.sin(now * 13)
          look.sy = 1 + 0.04 * Math.sin(now * 6.5)
          look.sx = 1 - 0.02 * Math.sin(now * 6.5)
          look.shake = { x: (rng() - 0.5) * 1.6, y: (rng() - 0.5) * 1.6 }
          if (hash(Math.floor(now * 7), Math.floor(perch.seed * 100)) > 0.72) {
            look.shake = { x: (rng() - 0.5) * Hp * 0.14, y: (rng() - 0.5) * Hp * 0.08 }
            fx = 0.3
          }
          if (seg.name === 'in' || seg.name === 'out') {
            // twist out of / into the portal, scaling about his middle
            const s = seg.name === 'in' ? 0.08 + 0.92 * easeOut(k * 1.3) : 1 - 0.92 * easeIn(k)
            look.sx *= s
            look.sy *= s
            look.sway += (1 - s) * (seg.name === 'in' ? 2.6 : -3)
            look.lift += 0.5 * h * (1 - s)
            fx = Math.max(fx, seg.name === 'in' ? (1 - k) * 0.7 : 0.3 + 0.5 * k)
          }
          if (seg.name === 'flicker') {
            look.shake = { x: (rng() - 0.5) * 8 * (0.4 + k), y: (rng() - 0.5) * 4 * (0.4 + k) }
            fx = 0.3 + 0.7 * k
          }
        }
        place(perch, h, look)
        cells = flicker(rasterize(), fx, now)
        lastCells = cells

        if (!reduced && (seg.name === 'hold' || seg.name === 'idle') && now > nextWisp) {
          wisp()
          nextWisp = now + (seg.name === 'idle' ? 0.1 + rng() * 0.2 : 0.08 + rng() * 0.12)
        }
      }

      stepParticles(dt)
      stepPuffs(dt)

      if (!draw) return
      ctx!.clearRect(0, 0, W, H)
      ctx!.font = `${fs}px ${MONO}`
      ctx!.textBaseline = 'top'
      drawPuffs()
      drawParticles(now, explodeAt)
      if (seg.name === 'reform') drawReform(now)
      if (seg.name === 'idle') drawShadow(idleLift)
      if (cells.length) drawCells(cells, idleStart >= 0 && now - idleStart < 0.12 ? MINT_HI : undefined)
    }

    // ---- easter egg: click him ----
    function overHim(x: number, y: number) {
      if (!clickable || !lastCells.length) return false
      const cx = Math.floor(x / cw), cy = Math.floor(y / chH)
      for (const c of lastCells) if (Math.abs(c.cx - cx) <= 2 && Math.abs(c.cy - cy) <= 1) return true
      return false
    }
    const interactive = (t: EventTarget | null) => t instanceof Element && !!t.closest('a, button, input, textarea, [role="dialog"]')
    let hovering = false
    const onMove = (e: MouseEvent) => {
      const over = !openRef.current && !interactive(e.target) && overHim(e.clientX, e.clientY)
      if (over !== hovering) { hovering = over; document.body.style.cursor = over ? 'pointer' : '' }
    }
    const onClick = (e: MouseEvent) => {
      if (openRef.current || interactive(e.target) || !overHim(e.clientX, e.clientY)) return
      hovering = false
      document.body.style.cursor = ''
      if (reduced || debugT !== null) { setResumeOpen(true); return }
      // jump the timeline to the explosion; it re-forms in the corner afterwards
      tOff = curNow - EXPLODE_START
      lastSeg = EXPLODE_I - 1
      clickable = false
      twKind = ''
      resumeAt = curNow + 0.65
    }
    document.addEventListener('mousemove', onMove)
    document.addEventListener('click', onClick)

    // ---- run ----
    const onResize = () => resize()
    window.addEventListener('resize', onResize)
    let raf = 0
    let last = 0
    let clock = 0
    const loop = (ms: number) => {
      const s = ms / 1000
      const dt = last ? Math.min(s - last, 1 / 30) : 1 / 60
      last = s
      clock += dt
      step(clock, dt, true)
      raf = requestAnimationFrame(loop)
    }
    const onVis = () => {
      if (document.hidden) { cancelAnimationFrame(raf); raf = 0 }
      else if (!raf && debugT === null && !reduced) { last = 0; raf = requestAnimationFrame(loop) }
    }
    document.addEventListener('visibilitychange', onVis)

    if (debugT !== null || reduced) {
      // still frame: simulate to the target time, draw once
      const target = reduced ? 20 : (debugT as number)
      for (let tt = 0; tt < target; tt += 1 / 60) step(tt, 1 / 60, false)
      step(target, 1 / 60, true)
    } else {
      raf = requestAnimationFrame(loop)
    }

    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('click', onClick)
      document.body.style.cursor = ''
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])

  // Portaled to <body> so page transforms can't break position: fixed, and so
  // it sits under the page content.
  return (
    <>
      {createPortal(<canvas ref={ref} className="runner-canvas" aria-hidden="true" />, document.body)}
      <ResumeModal open={resumeOpen} onClose={closeResume} />
    </>
  )
}
