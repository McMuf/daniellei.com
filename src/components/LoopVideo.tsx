import { useEffect, useRef } from 'react'

// Muted looping clip that only downloads once it's near the viewport and
// pauses when scrolled away (or when `active` is false, e.g. a carousel card
// that isn't in front), so a page of these stays light.
export default function LoopVideo({ src, label, active = true }: { src: string; label: string; active?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const visible = useRef(false)

  useEffect(() => {
    const v = ref.current
    if (!v) return
    const obs = new IntersectionObserver(
      ([e]) => {
        visible.current = e.isIntersecting
        if (e.isIntersecting && !v.src) v.src = src
        sync()
      },
      { rootMargin: '200px 0px' },
    )
    obs.observe(v)
    return () => obs.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src])

  useEffect(() => { sync() })

  function sync() {
    const v = ref.current
    if (!v || !v.src) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (visible.current && active && !reduced) v.play().catch(() => {})
    else v.pause()
  }

  return <video ref={ref} className="clip" muted loop playsInline preload="none" aria-label={label} />
}
