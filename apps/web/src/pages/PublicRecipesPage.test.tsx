import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { PublicRecipesPage } from './PublicRecipesPage'
import { importPublicRecipe } from '../api/recipes'
import { guideCopy } from '../components/welcomeGuideContent'
const state = vi.hoisted(() => ({ role: 'owner', hidden: false, fail: false, saved: false }))
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ account: { role: state.role, locale: 'en' } }) }))
vi.mock('../api/recipes', () => ({
  listPublicRecipes: async () => [
    { id: 6, name: 'Our bread', owner_family_name: 'Our family', owned_by_current_family: true, tags: ['Family favourite'], cuisine: 'Nordic', recipe_types: ['Bread'], image_url: null, family_rating: 3, nutrition: { calories: 710 }, detected_allergens: ['gluten'] },
    ...(!state.hidden ? [{ id: 5, name: 'Soup', owner_family_name: 'Neighbour', owned_by_current_family: false, tags: ['Vegetarian'], cuisine: 'French', recipe_types: ['Lunch'], image_url: null, family_rating: 4.5, nutrition: { calories: 300 }, saved_copy_id: state.saved ? 42 : null }] : []),
  ],
  getSharingPreferences: async () => ({ families: [{ id: 2, name: 'Neighbour', hidden: state.hidden }] }),
  setHiddenFamily: async (_id: number, enabled: boolean) => { if (state.fail) throw Error('failed'); state.hidden = enabled },
  importPublicRecipe: vi.fn(),
}))
beforeEach(() => { vi.spyOn(window, 'scrollTo').mockImplementation(() => {}) })
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); vi.mocked(importPublicRecipe).mockReset(); state.role = 'owner'; state.hidden = false; state.fail = false; state.saved = false })

it('shows allergen badges and filters flagged recipes from the public collection', async () => {
  render(<MemoryRouter><PublicRecipesPage /></MemoryRouter>)
  const bread = await screen.findByRole('link', { name: /Our bread/ })
  expect(within(bread).getByRole('list', { name: 'Possible allergens' })).toHaveTextContent('Gluten')
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
  fireEvent.click(screen.getByRole('button', { name: 'Gluten' }))
  expect(bread).not.toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Soup' })).toBeVisible()
  fireEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0])
  expect(screen.getByRole('link', { name: /Our bread/ })).toBeVisible()
})

it('draws from eligible public recipes and opens the recipe with Public browsing context', async () => {
  function Details() {
    const location = useLocation()
    return <p>{location.state?.fromPublicRecipes ? 'Public recipe details' : 'Family recipe details'}</p>
  }
  state.role = 'viewer'
  render(<MemoryRouter initialEntries={['/recipes/public']}><Routes>
    <Route path="/recipes/public" element={<PublicRecipesPage />} />
    <Route path="/recipes/5" element={<Details />} />
  </Routes></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Filters' }))
  fireEvent.click(screen.getByRole('checkbox', { name: /Hide my family/ }))
  vi.spyOn(Math, 'random').mockReturnValue(0)
  fireEvent.click(screen.getByRole('button', { name: 'Recipe roulette' }))
  const roulette = within(screen.getByRole('dialog'))
  fireEvent.click(roulette.getByRole('button', { name: 'Spin' }))
  expect(roulette.getByRole('status')).toHaveTextContent('Soup')
  fireEvent.click(roulette.getByRole('link', { name: 'Open recipe' }))
  expect(screen.getByText('Public recipe details')).toBeVisible()
})
it('renders the food icon on public recipes without a photo', async () => {
  render(<MemoryRouter><PublicRecipesPage /></MemoryRouter>)
  const card = await screen.findByRole('link', { name: /Soup/ })
  expect(card.querySelector('.recipe-card__image > .app-icon')).toHaveAttribute('aria-hidden', 'true')
})
it('replaces the import action with a link to the saved recipe', async () => {
  vi.mocked(importPublicRecipe).mockResolvedValue({ id: 42 } as Awaited<ReturnType<typeof importPublicRecipe>>)
  render(<MemoryRouter><PublicRecipesPage /></MemoryRouter>)
  fireEvent.click(await screen.findByRole('button', { name: 'Import to my family' }))
  expect(importPublicRecipe).toHaveBeenCalledExactlyOnceWith(5)
  expect(await screen.findByRole('link', { name: 'Open your copy' })).toHaveAttribute('href', '/recipes/42')
  expect(screen.queryByRole('button', { name: 'Import to my family' })).not.toBeInTheDocument()
})
it('offers the saved family copy on later visits, including for viewers', async () => {
  state.saved = true
  state.role = 'viewer'
  render(<MemoryRouter><PublicRecipesPage /></MemoryRouter>)
  expect(await screen.findByRole('link', { name: 'Open your copy' })).toHaveAttribute('href', '/recipes/42')
  expect(screen.queryByRole('button', { name: 'Import to my family' })).not.toBeInTheDocument()
})
it('reversibly hides another family while retaining your own recipes', async () => {
  render(<MemoryRouter><PublicRecipesPage /></MemoryRouter>)
  await screen.findByText('Soup')
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
  fireEvent.click(screen.getByText('Community recipe preferences'))
  fireEvent.click(screen.getByLabelText('Hide recipes from Neighbour'))
  await waitFor(() => expect(screen.queryByText('Soup')).not.toBeInTheDocument())
  expect(screen.getByText('Our bread')).toBeVisible()
  fireEvent.click(screen.getByLabelText('Hide recipes from Neighbour'))
  expect(await screen.findByText('Soup')).toBeInTheDocument()
})
it('lets viewers filter and preserves the list after a failed save', async () => {
  state.role = 'viewer'; state.fail = true
  render(<MemoryRouter><PublicRecipesPage /></MemoryRouter>)
  await screen.findByText('Soup')
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
  fireEvent.click(screen.getByText('Community recipe preferences'))
  expect(screen.queryByRole('button', { name: 'Import to my family' })).not.toBeInTheDocument()
  fireEvent.click(screen.getByLabelText('Hide recipes from Neighbour'))
  expect(await screen.findByText('The settings could not be saved.')).toBeInTheDocument()
  expect(screen.getByText('Soup')).toBeInTheDocument()
  expect(screen.getByLabelText('Hide recipes from Neighbour')).not.toBeChecked()
})
it('searches public recipes by type and family and offers imports for other families only', async () => {
  render(<MemoryRouter><PublicRecipesPage /></MemoryRouter>)
  await screen.findByText('Soup')
  const ownCard = screen.getByRole('heading', { name: 'Our bread' }).closest('article')!
  expect(within(ownCard).queryByRole('button', { name: 'Import to my family' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Import to my family' })).toBeVisible()
  const search = screen.getByRole('searchbox')
  fireEvent.change(search, { target: { value: ' Lunch ' } })
  expect(screen.getByText('Soup')).toBeVisible()
  expect(screen.queryByText('Our bread')).not.toBeInTheDocument()
  fireEvent.change(search, { target: { value: 'Our family' } })
  expect(screen.getByText('Our bread')).toBeVisible()
  expect(screen.queryByText('Soup')).not.toBeInTheDocument()
})
it('combines public recipe shortcuts, dropdowns, and rating and calorie sliders', async () => {
  render(<MemoryRouter><PublicRecipesPage /></MemoryRouter>)
  const shortcuts = within(await screen.findByRole('group', { name: 'Recipe type' }))
  fireEvent.click(shortcuts.getByRole('button', { name: 'Lunch' }))
  expect(screen.queryByText('Our bread')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: /^Filters/ }))
  expect(screen.getByRole('combobox', { name: 'Recipe type' })).toHaveValue('Lunch')
  fireEvent.click(shortcuts.getByRole('button', { name: 'All' }))
  fireEvent.change(screen.getByRole('combobox', { name: 'Cuisine' }), { target: { value: 'French' } })
  fireEvent.change(screen.getByRole('combobox', { name: 'Filter by tag' }), { target: { value: 'Vegetarian' } })
  expect(screen.getByText('Soup')).toBeVisible()
  fireEvent.change(screen.getByRole('slider', { name: 'Family rating range minimum' }), { target: { value: '4' } })
  expect(screen.getByText('Soup')).toBeVisible()
  fireEvent.change(screen.getByRole('slider', { name: 'Calories per serving maximum' }), { target: { value: '250' } })
  expect(screen.getByRole('heading', { name: 'No matching recipes' })).toBeVisible()
  fireEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0])
  fireEvent.change(screen.getByRole('combobox', { name: 'Sort recipes' }), { target: { value: 'rating' } })
  expect(screen.getAllByRole('article')[0]).toHaveTextContent('Soup')
  expect(screen.getByText('Our bread')).toBeVisible()
})

it('hides only own recipes in Public and applies the shared card-size preference', async () => {
  state.role = 'viewer'
  const view = render(<MemoryRouter><PublicRecipesPage /></MemoryRouter>)
  await screen.findByText('Our bread')
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
  const hideOwn = screen.getByRole('checkbox', { name: /Hide my family/ })
  fireEvent.click(hideOwn)
  expect(screen.queryByText('Our bread')).not.toBeInTheDocument()
  expect(screen.getByText('Soup')).toBeVisible()
  fireEvent.change(screen.getByRole('slider', { name: 'Recipe card size' }), { target: { value: '0' } })
  expect(view.container.querySelector('.recipe-collection--compact')).toBeVisible()
  expect(localStorage.getItem('madplanner.recipeCardSize')).toBe('0')
  fireEvent.click(hideOwn)
  expect(screen.getByText('Our bread')).toBeVisible()
})

it.each(['en', 'da', 'nl'] as const)('documents personal hiding in %s', (locale) => {
  const tip = guideCopy[locale].steps.find((step) => step[2] === '/recipes')![1]
  expect(tip).toContain({ en: 'Each account can hide', da: 'Hver konto kan skjule', nl: 'Elk account kan gezinnen verbergen' }[locale])
  expect(tip).toContain({ en: 'Hide my family’s recipes', da: 'Skjul min families opskrifter', nl: 'Verberg recepten van mijn gezin' }[locale])
})
