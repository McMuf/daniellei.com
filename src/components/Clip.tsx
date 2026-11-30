import type { ReactNode } from 'react'
import LoopVideo from './LoopVideo'

// A looping, muted screen recording with a numbered caption. Lighter than a GIF and pauses offscreen.
export default function Clip({ src, n, label, children }: { src: string; n: number; label: string; children: ReactNode }) {
  return (
    <figure className="fig clip-fig">
      <LoopVideo src={src} label={label} />
      <figcaption>
        <span className="fig-n">Fig. {n}.</span> {children}
      </figcaption>
    </figure>
  )
}
