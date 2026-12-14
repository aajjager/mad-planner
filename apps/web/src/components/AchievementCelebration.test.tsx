import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { AchievementCelebration } from './AchievementCelebration'
import { achievementCelebrationEvent, publishAchievementCelebration } from '../utils/achievementCelebration'
import type { AchievementProgress } from '../api/achievements'

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ account: { id: 7, family_id: 3, locale: 'en' } }) }))
afterEach(cleanup)

const badge = (rank: number, criterion = 'all'): AchievementProgress => ({
  kind: 'cooked', criterion, rank, count: rank === 1 ? 1 : 5, next_target: rank === 1 ? 5 : 10,
})
function publish(badges: AchievementProgress[], user = 7) {
  act(() => window.dispatchEvent(new CustomEvent(achievementCelebrationEvent, { detail: { user_id: user, family_id: 3, badges } })))
}
function mount() { render(<MemoryRouter><AchievementCelebration /></MemoryRouter>) }

it('celebrates first unlock and an upgrade without replaying duplicate events', () => {
  mount()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  publish([badge(1)], 100)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  publish([badge(1)])
  expect(screen.getByRole('dialog', { name: 'Achievement unlocked!' })).toBeVisible()
  expect(screen.getByText('Kitchen Apprentice')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Keep cooking' }))
  publish([badge(1)])
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  publish([badge(2)])
  expect(screen.getByRole('dialog', { name: 'Level up!' })).toBeVisible()
  expect(screen.getByText('Prep Cook')).toBeVisible()
})

it('groups simultaneous awards and keeps the newest level for each track', () => {
  mount()
  publish([badge(1), badge(1, 'rice')])
  expect(screen.getByRole('dialog', { name: 'Achievements unlocked!' })).toBeVisible()
  publish([badge(2, 'rice')])
  const dialog = screen.getByRole('dialog', { name: 'Level up!' })
  const list = within(dialog).getByRole('list', { name: 'Badges' })
  expect(within(list).getAllByRole('listitem')).toHaveLength(2)
  expect(within(list).getByText('Rice')).toBeVisible()
  expect(within(list).getByText('Prep Cook')).toBeVisible()
  expect(within(dialog).getByRole('link', { name: /View achievements/ })).toHaveAttribute('href', '/achievements')
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('publishes only explicit successful API award metadata', () => {
  const listener = vi.fn()
  window.addEventListener(achievementCelebrationEvent, listener)
  const headers = new Headers({ 'X-Achievement-Celebration': JSON.stringify({ user_id: 7, family_id: 3, badges: [badge(1)] }) })
  publishAchievementCelebration(new Response('{}', { status: 400, headers }))
  publishAchievementCelebration(new Response('{}', { status: 201 }))
  publishAchievementCelebration(new Response('{}', { status: 201, headers }))
  expect(listener).toHaveBeenCalledTimes(1)
  window.removeEventListener(achievementCelebrationEvent, listener)
})
