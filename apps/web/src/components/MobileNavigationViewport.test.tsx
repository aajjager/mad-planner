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
  const viewport = Object.assign(new EventTarget(), { height: 760, offsetTop: 0, width: 390, offsetLeft: 0, scale: 1 })
  vi.stubGlobal('visualViewport', viewport)
  const { unmount } = render(<MobileNavigationViewport><nav /></MobileNavigationViewport>)
  const frame = screen.getByRole('navigation').parentElement!
  const bottom = () => frame.style.getPropertyValue('--mobile-navigation-bottom')
  const width = () => frame.style.getPropertyValue('--mobile-navigation-width')
  const left = () => frame.style.getPropertyValue('--mobile-navigation-left')

  expect(bottom()).toBe('760px')
  expect(width()).toBe('390px')
  viewport.scale = 2
  viewport.dispatchEvent(new Event('resize'))
  expect(bottom()).toBe('')
  expect(width()).toBe('')
  expect(left()).toBe('')
  viewport.scale = 1
  viewport.height = 0
  window.dispatchEvent(new Event('resize'))
  expect(bottom()).toBe('')
  viewport.height = 720
  viewport.offsetTop = -16
  viewport.offsetLeft = -12
  viewport.dispatchEvent(new Event('scroll'))
  expect(bottom()).toBe('720px')
  expect(left()).toBe('0px')

  viewport.width = 0
  viewport.dispatchEvent(new Event('resize'))
  expect(bottom()).toBe('720px')
  expect(width()).toBe('')
  expect(left()).toBe('')

  unmount()
  vi.stubGlobal('visualViewport', undefined)
  render(<MobileNavigationViewport><nav /></MobileNavigationViewport>)
  expect(screen.getByRole('navigation').parentElement?.style.getPropertyValue('--mobile-navigation-bottom')).toBe('')
  expect(screen.getByRole('navigation').parentElement?.style.getPropertyValue('--mobile-navigation-width')).toBe('')
})

it('centers within the visible width when Safari reports a horizontal offset', () => {
  const viewport = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, width: 390, offsetLeft: 0, scale: 1 })
  vi.stubGlobal('visualViewport', viewport)
  const { unmount } = render(<MobileNavigationViewport><nav /></MobileNavigationViewport>)
  const frame = screen.getByRole('navigation').parentElement!
  const width = () => frame.style.getPropertyValue('--mobile-navigation-width')
  const left = () => frame.style.getPropertyValue('--mobile-navigation-left')

  expect(width()).toBe('390px')
  expect(left()).toBe('0px')
  viewport.width = 360
  viewport.offsetLeft = 24
  viewport.dispatchEvent(new Event('scroll'))
  expect(width()).toBe('360px')
  expect(left()).toBe('24px')
  viewport.width = 750
  viewport.offsetLeft = 0
  window.dispatchEvent(new Event('resize'))
  expect(width()).toBe('750px')
  expect(left()).toBe('0px')

  unmount()
  expect(width()).toBe('')
  expect(left()).toBe('')
})
