import { useEffect } from 'react'
import { createPortal } from 'react-dom'

// Resume overlay, opened by the ASCII-character easter eggs.
export const RESUME = '/resume.pdf'

export default function ResumeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return createPortal(
    <div className="resume-modal" role="dialog" aria-modal="true" aria-label="Resume" onClick={onClose}>
      <div className="resume-sheet" onClick={e => e.stopPropagation()}>
        <div className="resume-bar">
          <span>you caught him. here’s my resume</span>
          <a href={RESUME} target="_blank" rel="noopener noreferrer">open ↗</a>
          <a href={RESUME} download="Daniel-Lei-Resume.pdf">download</a>
          <button type="button" onClick={onClose} aria-label="Close resume">×</button>
        </div>
        <iframe src={`${RESUME}#navpanes=0&view=FitH`} title="Daniel Lei resume" />
      </div>
    </div>,
    document.body,
  )
}
