import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { AchievementsPage } from './AchievementsPage'
import { MarkCooked } from '../components/MarkCooked'
import { guideCopy } from '../components/welcomeGuideContent'
import { getCookingStatus, markRecipeCooked } from '../api/achievements'

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ account: { locale: 'en' } }) }))
vi.mock('../api/achievements', () => ({
  getAchievements: vi.fn().mockResolvedValue({
    progress: [
      { kind: 'imported', criterion: 'all', count: 12, rank: 3, next_target: 25 },
      { kind: 'cooked', criterion: 'spanish', count: 0, rank: 0, next_target: 1 },
      { kind: 'added', criterion: 'rice', count: 400, rank: 10, next_target: null },
    ],
    families: [{ id: 2, name: 'Garcia family', added: 5, imported: 2, cooked: 1,
      members: [{ id: 1, name: 'Ana', added: 1, imported: 2, cooked: 1 }] }],
  }),
  getCookingStatus: vi.fn().mockResolvedValue({ cooked: false }),
  markRecipeCooked: vi.fn().mockResolvedValue({ cooked: true }),
}))
afterEach(() => { cleanup(); vi.clearAllMocks() })

it('shows rank and progress, filters badges, and expands family members', async () => {
  render(<AchievementsPage />)
  const imports = within((await screen.findByRole('heading', { name: 'Recipe imports' })).closest('article')!)
  expect(imports.getByText('12 of 25 recipes imported')).toBeVisible()
  expect(imports.getByText('Line Cook')).toBeVisible()
  expect(imports.getByText('Next: Station Chef')).toBeVisible()
  expect(screen.getByText('Michelin-Starred Chef')).toBeVisible()
  expect(screen.getByText('Top rank reached')).toBeVisible()
  fireEvent.click(within(screen.getByRole('group', { name: 'Badges' })).getByRole('button', { name: 'Cooked' }))
  expect(screen.getByRole('heading', { name: 'Spanish' })).toBeVisible()
  expect(screen.queryByRole('heading', { name: 'Recipe imports' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Leaderboard' }))
  fireEvent.click(screen.getByText('Garcia family'))
  expect(within(screen.getByRole('list', { name: 'Members' })).getByText('Ana')).toBeVisible()
})

it('marks a recipe as cooked and restores the saved state when reopened', async () => {
  const view = render(<MemoryRouter><MarkCooked recipeId={4} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'Mark as cooked' }))
  const result = await screen.findByRole('link', { name: 'Marked as cooked' })
  expect(result).toHaveAttribute('href', '/achievements')
  expect(markRecipeCooked).toHaveBeenCalledExactlyOnceWith(4)
  view.unmount()
  vi.mocked(getCookingStatus).mockResolvedValueOnce({ cooked: true })
  render(<MemoryRouter><MarkCooked recipeId={4} /></MemoryRouter>)
  expect(await screen.findByRole('link', { name: 'Marked as cooked' })).toBeVisible()
})

it.each([['en', 'Achievements'], ['da', 'Bedrifter'], ['nl', 'Prestaties']] as const)('covers achievements in the %s guide', (locale, title) => {
  expect(guideCopy[locale].steps.find(step => step[2] === '/recipes')?.[1]).toContain(title)
})
