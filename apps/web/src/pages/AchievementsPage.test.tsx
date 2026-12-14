import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { AchievementsPage } from './AchievementsPage'
import { standingPlaces } from '../utils/achievementStandings'
import { MarkCooked } from '../components/MarkCooked'
import { guideCopy } from '../components/welcomeGuideContent'
import { getAchievementLeaderboard, getCookingStatus, markRecipeCooked } from '../api/achievements'

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ account: { locale: 'en', id: 1, family_id: 2 } }) }))
vi.mock('../api/achievements', () => ({
  getAchievements: vi.fn().mockResolvedValue({
    progress: [
      { kind: 'imported', criterion: 'all', count: 12, rank: 3, next_target: 25 },
      { kind: 'cooked', criterion: 'all', count: 0, rank: 0, next_target: 1 },
      { kind: 'cooked', criterion: 'spanish', count: 0, rank: 0, next_target: 1 },
      { kind: 'added', criterion: 'all', count: 400, rank: 8, next_target: 650 },
      { kind: 'added', criterion: 'rice', count: 400, rank: 10, next_target: null },
    ],
    families: [{ id: 2, name: 'Garcia family', added: 5, imported: 2, cooked: 1,
      members: [{ id: 1, name: 'Ana', added: 1, imported: 2, cooked: 1 }] }],
  }),
  getAchievementLeaderboard: vi.fn().mockResolvedValue({
    members: [
      { id: 1, name: 'Ana', count: 4, rank: 2, family_names: ['Garcia family'] },
      { id: 2, name: 'Sam', count: 4, rank: 2, family_names: ['Other family'] },
      { id: 3, name: 'Jo', count: 0, rank: 0, family_names: ['Other family'] },
    ],
    families: [{ id: 2, name: 'Garcia family', count: 8, rank: null, family_names: [], members: [{ id: 1, name: 'Ana', count: 4, rank: null, family_names: [] }] }],
  }),
  getCookingStatus: vi.fn().mockResolvedValue({ cooked: false }),
  markRecipeCooked: vi.fn().mockResolvedValue({ cooked: true }),
}))
afterEach(() => { cleanup(); vi.clearAllMocks(); vi.restoreAllMocks() })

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
  const members = within(await screen.findByRole('list', { name: 'Members' }))
  expect(members.getByText('Ana')).toBeVisible()
  expect(members.getByText('You')).toBeVisible()
  expect(members.getAllByLabelText('Place 1')).toHaveLength(2)
  expect(members.getByLabelText('Not ranked yet')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Families' }))
  const families = within(await screen.findByRole('list', { name: 'Families' }))
  expect(families.getByText('Garcia family')).toBeVisible()
  fireEvent.click(families.getByText('Members'))
  expect(within(families.getByRole('list', { name: 'Members' })).getByText('Ana')).toBeVisible()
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


it('opens the exact achievement from its card and switches to other activity tracks', async () => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)
  render(<AchievementsPage />)
  await screen.findByRole('heading', { name: 'Spanish' })
  fireEvent.click(screen.getByRole('button', { name: 'View leaderboard: Cooked · Spanish' }))
  expect(await screen.findByRole('combobox', { name: 'Achievement' })).toHaveValue('spanish')
  expect(getAchievementLeaderboard).toHaveBeenLastCalledWith('cooked', 'spanish', expect.any(AbortSignal))
  const list = within(await screen.findByRole('list', { name: 'Members' }))
  expect(list.getAllByText('Prep Cook')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button', { name: 'Added' }))
  fireEvent.change(screen.getByRole('combobox', { name: 'Achievement' }), { target: { value: 'rice' } })
  expect(getAchievementLeaderboard).toHaveBeenLastCalledWith('added', 'rice', expect.any(AbortSignal))
  fireEvent.click(screen.getByRole('button', { name: 'Families' }))
  const families = within(await screen.findByRole('list', { name: 'Families' }))
  fireEvent.click(families.getByText('Members'))
  expect(within(families.getByRole('list', { name: 'Members' })).getByText('Ana')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Imported' }))
  expect(getAchievementLeaderboard).toHaveBeenLastCalledWith('imported', 'all', expect.any(AbortSignal))
})

it('assigns equal competition places and leaves zero activity unranked', () => {
  const rows = [10, 7, 7, 3, 0].map((count, id) => ({ id, name: String(id), count, rank: null, family_names: [] }))
  expect(standingPlaces(rows).map(row => row.place)).toEqual([1, 2, 2, 4, null])
})
