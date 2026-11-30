import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { MobileNavigationViewport } from './MobileNavigationViewport'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('keeps navigation at the visual bottom as the browser controls resize and scroll the viewport', () => {
  const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 })
  vi.stubGlobal('visualViewport', viewport)
  const { unmount } = render(<MobileNavigationViewport><nav aria-label="Mobile navigation" /></MobileNavigationViewport>)
  const frame = screen.getByRole('navigation').parentElement!
  const bottom = () => frame.style.getPropertyValue('--mobile-navigation-bottom')

  expect(bottom()).toBe('844px')
  viewport.height = 758
  viewport.dispatchEvent(new Event('resize'))
  expect(bottom()).toBe('758px')
  viewport.offsetTop = 30
  viewport.dispatchEvent(new Event('scroll'))
  expect(bottom()).toBe('788px')
  viewport.height = 844
  viewport.offsetTop = 0
  window.dispatchEvent(new Event('pageshow'))
  expect(bottom()).toBe('844px')

  unmount()
  viewport.height = 500
  viewport.dispatchEvent(new Event('resize'))
  expect(bottom()).toBe('')
})

it('uses CSS fallback for pinch zoom, incomplete measurements and browsers without a visual viewport', () => {
  const viewport = Object.assign(new EventTarget(), { height: 760, offsetTop: 0, scale: 1 })
  vi.stubGlobal('visualViewport', viewport)
  const { unmount } = render(<MobileNavigationViewport><nav /></MobileNavigationViewport>)
  const frame = screen.getByRole('navigation').parentElement!
  const bottom = () => frame.style.getPropertyValue('--mobile-navigation-bottom')

  expect(bottom()).toBe('760px')
  viewport.scale = 2
  viewport.dispatchEvent(new Event('resize'))
  expect(bottom()).toBe('')
  viewport.scale = 1
  viewport.height = 0
  window.dispatchEvent(new Event('resize'))
  expect(bottom()).toBe('')
  viewport.height = 720
  viewport.offsetTop = -16
  viewport.dispatchEvent(new Event('scroll'))
  expect(bottom()).toBe('720px')

  unmount()
  vi.stubGlobal('visualViewport', undefined)
  render(<MobileNavigationViewport><nav /></MobileNavigationViewport>)
  expect(screen.getByRole('navigation').parentElement?.style.getPropertyValue('--mobile-navigation-bottom')).toBe('')
})
