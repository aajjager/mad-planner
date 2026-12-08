import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RecipeListPage } from './RecipeListPage'
import { guideCopy } from '../components/welcomeGuideContent'
import type { Recipe } from '../api/recipes'

const auth = vi.hoisted(() => ({ role: 'viewer', locale: 'en' }))
const types = vi.hoisted(() => ({ list: vi.fn(), extraRecipes: [] as Partial<Recipe>[] }))
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ account: { role: auth.role, locale: auth.locale } }) }))
vi.mock('../api/auth', () => ({ listRecipeTypes: types.list }))
vi.mock('../api/recipes', () => ({ listRecipes: () => Promise.resolve([
  { id: 1, owned_by_current_family: true, family_rating: 4, name: 'Apple soup', description: 'A warm soup.', tags: [], recipe_types: ['Lunch'], nutrition: null, total_time_minutes: 20 },
  { id: 2, owned_by_current_family: true, family_rating: 3, name: 'Burger', description: 'A family favourite.', tags: [], recipe_types: ['Dinner', 'Grill night'], nutrition: null, total_time_minutes: 30, image_url: '/media/portrait-cookbook.jpg' },
  ...types.extraRecipes,
]) }))

beforeEach(() => {
  localStorage.clear()
  auth.role = 'viewer'
  auth.locale = 'en'
  types.extraRecipes = []
  types.list.mockReset().mockResolvedValue([{ id: 1, name: 'Dinner' }, { id: 2, name: 'Beverages' }])
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })
const show = () => render(<MemoryRouter><RecipeListPage /></MemoryRouter>)

it('crosses out exclusions and hides flagged recipes from the collection and Roulette', async () => {
  types.extraRecipes = [{ id: 8, name: 'Almond biscuit', tags: [], detected_allergens: ['gluten', 'nuts'] }]
  show()
  const badge = within(await screen.findByRole('link', { name: /Almond biscuit/ })).getByRole('list', { name: 'Possible allergens' })
  expect(badge).toHaveTextContent('Gluten')
  expect(badge).toHaveTextContent('Tree nuts')
  fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
  const filters = within(screen.getByRole('group', { name: 'Hide detected allergens' }))
  expect(filters.getAllByRole('button')).toHaveLength(14)
  const nuts = filters.getByRole('button', { name: 'Tree nuts' })
  fireEvent.click(nuts)
  expect(nuts).toHaveAttribute('aria-pressed', 'true')
  expect(nuts.querySelector('.allergen-filters__cross')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: /Almond biscuit/ })).not.toBeInTheDocument()

  vi.spyOn(Math, 'random').mockReturnValue(0.99)
  fireEvent.click(screen.getByRole('button', { name: 'Recipe roulette' }))
  const roulette = within(screen.getByRole('dialog'))
  fireEvent.click(roulette.getByRole('button', { name: 'Spin' }))
  expect(roulette.getByRole('status')).toHaveTextContent('Burger')
  fireEvent.click(roulette.getByRole('button', { name: 'Close roulette' }))
  fireEvent.click(nuts)
  expect(nuts).toHaveAttribute('aria-pressed', 'false')
  expect(nuts.querySelector('.allergen-filters__cross')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: /Almond biscuit/ })).toBeVisible()
})

describe('recipe roulette', () => {
  beforeEach(() => {
    types.extraRecipes = [
      { id: 3, name: 'Risotto', tags: [], recipe_types: ['Dinner'], image_url: '/media/risotto.jpg', preparation_time_minutes: 10, cooking_time_minutes: 21, family_rating: 4.5 },
      { id: 4, name: 'Sunday roast', tags: [], recipe_types: ['Dinner'], total_time_minutes: 61, family_rating: 5 },
      { id: 5, name: 'Lemonade', tags: [], recipe_types: ['Beverages'] },
      { id: 6, name: 'Stew', tags: [], recipe_types: ['Dinner'], total_time_minutes: 60 },
    ]
  })

  it('combines type, time, and minimum rating, and opens the winning recipe', async () => {
    show()
    fireEvent.change(await screen.findByRole('searchbox'), { target: { value: 'Apple' } })
    fireEvent.click(screen.getByRole('button', { name: 'Recipe roulette' }))
    const roulette = within(screen.getByRole('dialog', { name: 'Recipe roulette' }))
    const time = roulette.getByRole('combobox', { name: 'Recipe time' })
    const rating = roulette.getByRole('combobox', { name: 'Minimum rating' })
    const type = roulette.getByRole('combobox', { name: 'Recipe type' })
    const spin = () => fireEvent.click(roulette.getByRole('button', { name: 'Spin' }))

    fireEvent.change(type, { target: { value: 'Dinner' } })
    fireEvent.change(time, { target: { value: 'rouletteMedium' } })
    fireEvent.change(rating, { target: { value: '4.5' } })
    spin()
    expect(roulette.getByRole('status')).toHaveTextContent('Risotto')
    expect(roulette.getByRole('status')).toHaveTextContent('31 min')
    expect(within(roulette.getByRole('status')).getByAltText('')).toHaveAttribute('src', '/media/risotto.jpg')
    expect(roulette.getByRole('link', { name: 'Open recipe' })).toHaveAttribute('href', '/recipes/3')

    fireEvent.change(time, { target: { value: 'rouletteLong' } })
    spin()
    const result = roulette.getByRole('status')
    expect(result).toHaveTextContent('Sunday roast')
    expect(within(result).queryByAltText('')).not.toBeInTheDocument()
    expect(result.querySelector('.recipe-card__image > svg')).toHaveAttribute('aria-hidden', 'true')
    fireEvent.change(time, { target: { value: 'rouletteShort' } })
    spin()
    expect(result).toHaveTextContent('No recipes match')
    expect(result.querySelector('.recipe-card__image')).not.toBeInTheDocument()
    fireEvent.change(rating, { target: { value: '3' } })
    spin()
    expect(roulette.getByRole('status')).toHaveTextContent('Burger')

    fireEvent.change(type, { target: { value: 'Beverages' } })
    fireEvent.change(rating, { target: { value: '0' } })
    spin()
    expect(roulette.getByRole('status')).toHaveTextContent('No recipes match')
    fireEvent.change(time, { target: { value: '' } })
    spin()
    expect(roulette.getByRole('status')).toHaveTextContent('Lemonade')
    fireEvent.click(roulette.getByRole('button', { name: 'Close roulette' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('searchbox')).toHaveValue('Apple')
  })

  it('can pick a different match on the next spin and includes the 60-minute cutoff', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Recipe roulette' }))
    const roulette = within(screen.getByRole('dialog'))
    fireEvent.change(roulette.getByRole('combobox', { name: 'Recipe time' }), { target: { value: 'rouletteMedium' } })
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99)
    fireEvent.click(roulette.getByRole('button', { name: 'Spin' }))
    expect(roulette.getByRole('status')).toHaveTextContent('Stew')
    fireEvent.click(roulette.getByRole('button', { name: 'Spin again' }))
    expect(roulette.getByRole('status')).toHaveTextContent('Risotto')
    expect(random).toHaveBeenCalledTimes(2)
  })
})

it.each([['en', 'Recipe roulette'], ['da', 'Opskriftsroulette'], ['nl', 'Receptenroulette']] as const)('explains roulette in the %s guide', (locale, title) => {
  expect(guideCopy[locale].steps.find((step) => step[2] === '/recipes')?.[1]).toContain(title)
})

it.each([['en', 'Spices'], ['da', 'Krydderier'], ['nl', 'Specerijen']] as const)('mentions Spices in the %s guide', (locale, label) => {
  expect(guideCopy[locale].steps.find((step) => step[2] === '/recipes')?.[1]).toContain(label)
})

describe('recipe type shortcuts', () => {
  it('updates icon, filter, and card labels without changing the saved type selection', async () => {
    auth.locale = 'da'
    types.extraRecipes = [{ id: 8, name: 'Sponge', tags: [], recipe_types: ['Cake'] }]
    const view = show()
    const row = await screen.findByRole('group', { name: /opskriftstype/i })
    const dinner = within(row).getByRole('button', { name: 'Aftensmad' })
    expect(within(row).getByRole('button', { name: 'Drikkevarer' })).toBeVisible()
    expect(within(row).getByRole('button', { name: 'Kage' })).toBeVisible()
    expect(within(row).getByRole('button', { name: 'Grill night' })).toBeVisible()
    fireEvent.click(dinner)
    expect(dinner).toHaveAttribute('aria-pressed', 'true')
    expect(within(screen.getByRole('link', { name: /Burger/ })).getByText('Aftensmad')).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Apple soup' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /filtre/i }))
    const select = screen.getByRole('combobox', { name: /opskriftstype/i })
    expect(within(select).getByRole('option', { name: 'Aftensmad' })).toHaveValue('Dinner')
    expect(select).toHaveValue('Dinner')

    auth.locale = 'nl'
    view.rerender(<MemoryRouter><RecipeListPage /></MemoryRouter>)
    expect(within(row).getByRole('button', { name: 'Avondeten' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(row).getByRole('button', { name: 'Taart' })).toBeVisible()
    expect(within(select).getByRole('option', { name: 'Avondeten' })).toHaveValue('Dinner')
    expect(select).toHaveValue('Dinner')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Avondeten' } })
    expect(screen.getByRole('heading', { name: 'Burger' })).toBeVisible()
  })

  it('filters by Spices using its icon and returns to all recipes', async () => {
    types.list.mockResolvedValue([{ id: 8, name: 'Spices' }])
    types.extraRecipes = [{ id: 9, name: 'Taco seasoning', tags: [], recipe_types: ['Spices'] }]
    show()
    const row = within(await screen.findByRole('group', { name: 'Recipe type' }))
    const spices = row.getByRole('button', { name: 'Spices' })
    expect(spices.querySelector('svg')).toHaveAttribute('aria-hidden', 'true')
    fireEvent.click(spices)
    expect(spices).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', { name: 'Taco seasoning' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Burger' })).not.toBeInTheDocument()

    fireEvent.click(row.getByRole('button', { name: 'All' }))
    expect(spices).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('heading', { name: 'Burger' })).toBeVisible()
  })

  it('combines configured and in-use types and applies just one type filter', async () => {
    show()
    const row = within(await screen.findByRole('group', { name: 'Recipe type' }))
    expect(row.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
    expect(row.getAllByRole('button', { name: 'Dinner' })).toHaveLength(1)
    fireEvent.click(row.getByRole('button', { name: 'Dinner' }))
    expect(screen.getByRole('heading', { name: 'Burger' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Apple soup' })).not.toBeInTheDocument()
    expect(row.getByRole('button', { name: 'Dinner' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(row.getByRole('button', { name: 'Grill night' }))
    expect(screen.getByRole('heading', { name: 'Burger' })).toBeVisible()
    fireEvent.click(row.getByRole('button', { name: 'Beverages' }))
    expect(screen.getByRole('heading', { name: 'No matching recipes' })).toBeVisible()
    fireEvent.click(row.getByRole('button', { name: 'Lunch' }))
    expect(screen.getByRole('heading', { name: 'Apple soup' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Burger' })).not.toBeInTheDocument()
  })

  it('shares state with the filter panel and keeps search when choosing All', async () => {
    show()
    const row = within(await screen.findByRole('group', { name: 'Recipe type' }))
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
    const dropdown = screen.getByRole('combobox', { name: 'Recipe type' })
    fireEvent.change(dropdown, { target: { value: 'Dinner' } })
    expect(row.getByRole('button', { name: 'Dinner' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Apple' } })
    fireEvent.click(row.getByRole('button', { name: 'All' }))
    expect(dropdown).toHaveValue('')
    expect(screen.getByRole('searchbox')).toHaveValue('Apple')
    expect(screen.getByRole('heading', { name: 'Apple soup' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Burger' })).not.toBeInTheDocument()
  })

  it('keeps types already used by recipes available if family settings cannot load', async () => {
    types.list.mockRejectedValue(new Error('Could not load settings'))
    show()
    const row = within(await screen.findByRole('group', { name: 'Recipe type' }))
    fireEvent.click(row.getByRole('button', { name: 'Lunch' }))
    expect(screen.getByRole('heading', { name: 'Apple soup' })).toBeVisible()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('recipe collection sizing', () => {
  it('renders a decorative food icon for a recipe with no photo', async () => {
    show()
    const card = await screen.findByRole('link', { name: /Apple soup/ })
    expect(card.querySelector('.recipe-card__image > .app-icon')).toHaveAttribute('aria-hidden', 'true')
  })

  it('keeps the saved cookbook photo in the recipe link at every card size', async () => {
    show()
    const card = await screen.findByRole('link', { name: /Burger/ })
    const photo = within(card).getByAltText('')
    const slider = screen.getByRole('slider', { name: 'Recipe card size' })

    for (const size of ['0', '1', '2']) {
      fireEvent.change(slider, { target: { value: size } })
      expect(photo).toBeInTheDocument()
      expect(photo).toHaveAttribute('src', '/media/portrait-cookbook.jpg')
    }
  })

  it('keeps public recipes available without a selection menu or an add button in the collection', async () => {
    auth.role = 'owner'
    show()
    await screen.findByText('Apple soup')
    expect(screen.queryByRole('link', { name: 'Add recipe' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Public recipes' })).toHaveAttribute('href', '/recipes/public')
    expect(screen.queryByLabelText('More recipe actions')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Select recipes' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Apple soup/ })).toHaveAttribute('href', '/recipes/1')
  })

  it('keeps search available and preserves filters when the panel closes', async () => {
    show()
    const toggle = await screen.findByRole('button', { name: 'Filters' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('combobox', { name: 'Sort recipes' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Apple' } })
    fireEvent.click(toggle)
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort recipes' }), { target: { value: 'rating' } })
    fireEvent.click(toggle)
    expect(screen.getByRole('searchbox')).toHaveValue('Apple')
    expect(screen.queryByText('Burger')).not.toBeInTheDocument()
    fireEvent.click(toggle)
    expect(screen.getByRole('combobox', { name: 'Sort recipes' })).toHaveValue('rating')
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(screen.getByText('Burger')).toBeInTheDocument()
  })

  it('remembers the chosen size without losing search or recipe links', async () => {
    const view = show()
    const slider = await screen.findByRole('slider', { name: 'Recipe card size' })
    expect(slider).toHaveAttribute('aria-valuetext', 'Comfortable')
    expect(view.container.querySelector('.recipe-collection--comfortable')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Apple' } })
    fireEvent.change(slider, { target: { value: '0' } })
    expect(view.container.querySelector('.recipe-collection--compact')).toBeInTheDocument()
    expect(slider).toHaveAttribute('aria-valuetext', 'Compact')
    expect(screen.queryByText('Burger')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Apple soup/ })).toHaveAttribute('href', '/recipes/1')
    expect(localStorage.getItem('madplanner.recipeCardSize')).toBe('0')
    view.unmount()
    const reopened = show()
    expect(await screen.findByRole('slider', { name: 'Recipe card size' })).toHaveValue('0')
    fireEvent.change(screen.getByRole('slider', { name: 'Recipe card size' }), { target: { value: '2' } })
    expect(reopened.container.querySelector('.recipe-collection--large')).toBeInTheDocument()
  })

  it('falls back safely for invalid saved settings and unavailable storage', async () => {
    localStorage.setItem('madplanner.recipeCardSize', '99')
    const view = show()
    expect(await screen.findByRole('slider', { name: 'Recipe card size' })).toHaveValue('1')
    view.unmount()
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    show()
    const slider = await screen.findByRole('slider', { name: 'Recipe card size' })
    fireEvent.change(slider, { target: { value: '2' } })
    expect(slider).toHaveAttribute('aria-valuetext', 'Large')
  })

  it.each(['en', 'da', 'nl'] as const)('explains collection sizing in the %s welcome guide', (locale) => {
    const tip = guideCopy[locale].steps.find((step) => step[2] === '/recipes')!
    expect(tip[1]).toContain({ en: 'Recipe card size', da: 'Opskriftskortets størrelse', nl: 'Grootte receptkaarten' }[locale])
    expect(tip[1]).toContain({ en: 'food icon', da: 'madikon', nl: 'voedselicoon' }[locale])
  })
})
