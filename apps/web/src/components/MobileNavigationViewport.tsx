import { useEffect, useRef, type ReactNode } from 'react'

export function MobileNavigationViewport({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = frame.current
    const viewport = window.visualViewport
    if (!element || !viewport) return

    // Keep the frame aligned with the visible edges during toolbar and viewport changes.
    const resetHorizontalAlignment = () => {
      element.style.removeProperty('--mobile-navigation-left')
      element.style.removeProperty('--mobile-navigation-width')
    }
    const alignNavigation = () => {
      const { offsetTop, height, offsetLeft, width, scale } = viewport
      const unzoomed = scale <= 1.01
      const bottom = Math.max(0, offsetTop) + height
      if (unzoomed && height > 0 && Number.isFinite(bottom)) {
        element.style.setProperty('--mobile-navigation-bottom', `${bottom}px`)
      } else {
        element.style.removeProperty('--mobile-navigation-bottom')
      }
      if (unzoomed && width > 0 && Number.isFinite(width) && Number.isFinite(offsetLeft)) {
        element.style.setProperty('--mobile-navigation-left', `${Math.max(0, offsetLeft)}px`)
        element.style.setProperty('--mobile-navigation-width', `${width}px`)
      } else {
        resetHorizontalAlignment()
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
      resetHorizontalAlignment()
    }
  }, [])

  return <div className="mobile-navigation-viewport" ref={frame}>{children}</div>
}
