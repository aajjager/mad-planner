import { useEffect, useRef, type ReactNode } from 'react'

export function MobileNavigationViewport({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = frame.current
    const viewport = window.visualViewport
    if (!element || !viewport) return

    // The layout viewport can disagree with the visible edge while mobile
    // browser controls animate. Anchor from the top and put the bar inside
    // that frame at the reported visual bottom.
    const alignNavigation = () => {
      const bottom = Math.max(0, viewport.offsetTop) + viewport.height
      if (viewport.scale <= 1.01 && viewport.height > 0 && Number.isFinite(bottom)) {
        element.style.setProperty('--mobile-navigation-bottom', `${bottom}px`)
      } else {
        element.style.removeProperty('--mobile-navigation-bottom')
      }
    }

    alignNavigation()
    viewport.addEventListener('resize', alignNavigation)
    viewport.addEventListener('scroll', alignNavigation)
    window.addEventListener('resize', alignNavigation)
    window.addEventListener('pageshow', alignNavigation)
    return () => {
      viewport.removeEventListener('resize', alignNavigation)
      viewport.removeEventListener('scroll', alignNavigation)
      window.removeEventListener('resize', alignNavigation)
      window.removeEventListener('pageshow', alignNavigation)
      element.style.removeProperty('--mobile-navigation-bottom')
    }
  }, [])

  return <div className="mobile-navigation-viewport" ref={frame}>{children}</div>
}
