import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { inferMealTypes, parseServingCount } from './api/recipes'
import * as clipboard from './utils/clipboard'
import { currentVersion, releases } from './utils/releases'

const jsonResponse = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } })
const account = { id: 1, email: 'owner@example.com', display_name: 'Owner', family_id: 1, family_name: 'Test family', role: 'owner', locale: 'en', show_nutrition: true, dark_mode: false, accent_theme: 'sage', browser_notifications_enabled: false, mfa_enabled: false }
const familySettings = { household_size: 2, leftovers_enabled: true, cooking_mode_enabled: true, plan_reminders_enabled: true, plan_reminder_weeks: 1, planning_suggestion_mode: 'review', rating_filter_enabled: false, rating_minimum: 3, rating_target_percent: 50, rated_recipe_count: 0, rating_filter_eligible: false, enabled_meal_types: ['breakfast', 'lunch', 'dinner'] }
const recipeTypes = [{ id: 1, name: 'Breakfast', meal_type: 'breakfast' }, { id: 2, name: 'Lunch', meal_type: 'lunch' }, { id: 3, name: 'Dinner', meal_type: 'dinner' }]
const authResponse = (input: RequestInfo | URL) => {
  const url = String(input)
  if (url.includes('/auth/status')) return jsonResponse({ setup_required: false })
  if (url.endsWith('/admin/openai')) return jsonResponse({ source: 'none', can_save: true })
  if (url.includes('/auth/me')) return jsonResponse(account)
  if (url.includes('/family/settings')) return jsonResponse(familySettings)
  if (url.includes('/family/recipe-types')) return jsonResponse(recipeTypes)
  if (url.includes('/recipes/sharing/preferences')) return jsonResponse({ families: [] })
  return null
}

describe('App', () => {
  it.each([true, false])('shows instance settings only to system administrators (%s)', async (systemAdmin) => {
    window.history.pushState({}, '', '/admin')
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(
      String(input).endsWith('/auth/me') ? jsonResponse({ ...account, is_system_admin: systemAdmin }) : authResponse(input) ?? jsonResponse([]),
    ))
    render(<App />)
    await screen.findByRole('heading', { name: 'Manage access.' })
    if (systemAdmin) {
      expect(await screen.findByLabelText('OpenAI API key')).toHaveAttribute('type', 'password')
    } else {
      expect(screen.queryByRole('heading', { name: 'OpenAI integration' })).not.toBeInTheDocument()
      expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/admin/openai'))).toBe(false)
    }
  })

  it.each(['owner', 'editor', 'planner', 'viewer'])('opens Recipes at the site root and centres it in the %s mobile navigation', async (role) => {
    window.history.pushState({}, '', '/')
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(String(input).includes('/auth/me') ? jsonResponse({ ...account, role }) : authResponse(input) ?? jsonResponse([])))
    render(<App />)
    await screen.findByRole('heading', { name: 'Recipes' })
    expect(window.location.pathname).toBe('/recipes')
    const nav = within(screen.getByRole('navigation', { name: 'Mobile navigation' }))
    const links = nav.getAllByRole('link')
    expect(links).toHaveLength(5)
    expect(links[2]).toHaveAttribute('href', '/recipes')
    expect(links[2]).toHaveAttribute('aria-current', 'page')
    expect(nav.getByRole('link', { name: 'Planner' })).toHaveAttribute('href', '/planner')
    expect(nav.getByRole('link', { name: 'Groceries' })).toHaveAttribute('href', '/grocery-list')
    expect(nav.getByRole('link', { name: /Family/ })).toHaveAttribute('href', '/family')
    expect(Boolean(nav.queryByRole('link', { name: 'Admin' }))).toBe(role === 'owner')
    expect(Boolean(nav.queryByRole('link', { name: 'Updates' }))).toBe(role !== 'owner')
    const topBar = within(screen.getByRole('banner'))
    const canAdd = role === 'owner' || role === 'editor'
    expect(Boolean(topBar.queryByRole('link', { name: 'Add recipe' }))).toBe(canAdd)
    expect(screen.queryAllByRole('link', { name: 'Add recipe' })).toHaveLength(canAdd ? 1 : 0)
  })

  it.each(['/recipes', '/recipes/public'])('puts Roulette beside Add recipe on %s', async (path) => {
    window.history.pushState({}, '', path)
    const recipes = [{ id: 8, name: 'Roast chicken', tags: [], recipe_types: ['Dinner'], owned_by_current_family: true }]
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      return Promise.resolve(authResponse(input) ?? jsonResponse(/\/api\/v1\/recipes(?:\/public)?$/.test(url) ? recipes : []))
    })
    render(<App />)
    const header = within(await screen.findByRole('banner'))
    const roulette = await header.findByRole('button', { name: 'Recipe roulette' })
    const add = header.getByRole('link', { name: 'Add recipe' })
    expect(roulette).toHaveClass('header-icon-button')
    expect(add).toHaveClass('header-icon-button')
    expect(roulette.closest('.header-recipe-actions')).toBe(add.closest('.header-recipe-actions'))
    expect(within(screen.getByRole('main')).queryByRole('button', { name: 'Recipe roulette' })).not.toBeInTheDocument()

    fireEvent.click(roulette)
    const dialog = screen.getByRole('dialog', { name: 'Recipe roulette' })
    expect(roulette).toHaveAttribute('aria-controls', dialog.id)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Spin' }))
    expect(within(dialog).getByRole('heading', { name: 'Roast chicken' })).toBeVisible()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close roulette' }))
    fireEvent.click(add)
    await screen.findByRole('heading', { name: 'How would you like to add a recipe?' })
    expect(header.queryByRole('button', { name: 'Recipe roulette' })).not.toBeInTheDocument()
  })

  it('switches recipe collections with a consistent navigation bar', async () => {
    window.history.pushState({}, '', '/recipes')
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(authResponse(input) ?? jsonResponse([])))
    render(<App />)
    const tabs = within(await screen.findByRole('navigation', { name: 'Recipe collections' }))
    expect(tabs.getByRole('link', { name: 'Your recipes' })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(tabs.getByRole('link', { name: 'Public recipes' }))
    const publicTabs = within(await screen.findByRole('navigation', { name: 'Recipe collections' }))
    expect(publicTabs.getByRole('link', { name: 'Public recipes' })).toHaveAttribute('aria-current', 'page')
    expect(publicTabs.getByRole('link', { name: 'Your recipes' })).not.toHaveAttribute('aria-current')
    expect(window.location.pathname).toBe('/recipes/public')
    fireEvent.click(publicTabs.getByRole('link', { name: 'Your recipes' }))
    await waitFor(() => expect(window.location.pathname).toBe('/recipes'))
    expect(within(screen.getByRole('navigation', { name: 'Recipe collections' })).getByRole('link', { name: 'Your recipes' })).toHaveAttribute('aria-current', 'page')
  })

  it('opens guidance on demand from Family Help and keeps it open while exploring', async () => {
    localStorage.removeItem('madplanner:welcome:1:1')
    window.history.pushState({}, '', '/recipes')
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(authResponse(input) ?? jsonResponse([])))
    render(<App />)
    const nav = within(await screen.findByRole('navigation', { name: 'Mobile navigation' }))
    expect(screen.queryByRole('button', { name: 'Welcome guide' })).not.toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: 'Welcome guide' })).not.toBeInTheDocument()
    fireEvent.click(nav.getByRole('link', { name: 'Family' }))
    const help = within(await screen.findByRole('region', { name: 'Help' }))
    document.getElementById('personal-settings')!.scrollIntoView = vi.fn()
    expect(screen.queryByRole('complementary', { name: 'Welcome guide' })).not.toBeInTheDocument()
    fireEvent.click(help.getByRole('button', { name: 'Family settings guide' }))
    const settingsGuide = within(screen.getByRole('complementary', { name: 'Welcome guide' }))
    expect(settingsGuide.getByRole('heading', { name: 'Make the app your own' })).toBeInTheDocument()
    expect(window.location.hash).toBe('#personal-settings')
    fireEvent.click(settingsGuide.getByRole('button', { name: 'Close guide' }))
    fireEvent.click(help.getByRole('button', { name: 'Welcome guide' }))
    const guide = within(screen.getByRole('complementary', { name: 'Welcome guide' }))
    expect(guide.getByRole('heading', { name: 'Welcome to Plain Food' })).toBeInTheDocument()
    fireEvent.click(guide.getByRole('button', { name: 'Next tip' }))
    expect(await screen.findByRole('navigation', { name: 'Recipe collections' })).toBeInTheDocument()
    expect(guide.getByRole('heading', { name: 'Your recipe collection' })).toBeInTheDocument()
  })

  it('groups creation methods behind Add recipe and keeps browsing uncluttered', async () => {
    window.history.pushState({}, '', '/recipes')
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(authResponse(input) ?? jsonResponse([])))
    render(<App />)
    await screen.findByRole('heading', { name: 'Recipes' })
    const main = within(screen.getByRole('main'))
    expect(main.queryByRole('link', { name: 'Scan book' })).not.toBeInTheDocument()
    expect(main.queryByRole('link', { name: 'Import from URL' })).not.toBeInTheDocument()
    const add = within(screen.getByRole('banner')).getByRole('link', { name: 'Add recipe' })
    expect(add).toHaveAttribute('href', '/recipes/add')
    fireEvent.click(add)
    await screen.findByRole('heading', { name: 'How would you like to add a recipe?' })
    for (const [name, path] of [['Import from URL', '/recipes/import'], ['Manual recipe', '/recipes/new'], ['Scan book', '/recipes/scan'], ['Import CookBook', '/recipes/import/cookbook']]) {
      expect(main.getByRole('link', { name: new RegExp(name) })).toHaveAttribute('href', path)
    }
    fireEvent.click(main.getByRole('link', { name: /Import from URL/ }))
    expect(await main.findByRole('link', { name: /Add recipe/ })).toHaveAttribute('href', '/recipes/add')
    expect(fetch.mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(true)
  })

  it.each(['viewer', 'planner'])('keeps the creation menu unavailable to %s accounts', async (role) => {
    window.history.pushState({}, '', '/recipes/add')
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(String(input).includes('/auth/me') ? jsonResponse({ ...account, role }) : authResponse(input) ?? jsonResponse([])))
    render(<App />)
    await screen.findByRole('heading', { name: 'Recipes' })
    expect(screen.queryByRole('link', { name: 'Add recipe' })).not.toBeInTheDocument()
    expect(window.location.pathname).toBe('/recipes')
  })

  it('reviews and saves the introduction from a scanned cookbook page', async () => {
    window.history.pushState({}, '', '/recipes/scan')
    const preview = { name: 'Chili con carne', description: 'A family favourite.', ingredients: ['350 g beef'], instructions: ['Simmer for thirty minutes.'], raw_text: 'Chili con carne', warnings: [] }
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input)
      if (url.includes('/recipe-scans/preview')) return Promise.resolve(jsonResponse(preview))
      if (url.endsWith('/recipes') && init?.method === 'POST') return Promise.resolve(jsonResponse({ id: 999, ...preview, tags: [], meal_types: [], recipe_types: [] }))
      return Promise.resolve(authResponse(input) ?? jsonResponse([]))
    })
    render(<App />)
    const file = new File(['photo'], 'page.jpg', { type: 'image/jpeg' })
    fireEvent.change(await screen.findByLabelText('Recipe page photo'), { target: { files: [file] } })
    fireEvent.click(screen.getByRole('button', { name: 'Scan page' }))
    const description = await screen.findByLabelText('Description')
    expect(description).toHaveValue('A family favourite.')
    expect(screen.getByText(/Text recognition can miss/)).toBeInTheDocument()
    fireEvent.change(description, { target: { value: 'Reviewed introduction.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Dinner' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save scanned recipe' }))
    await waitFor(() => expect(fetch.mock.calls.some(([url, init]) => String(url).endsWith('/recipes') && init?.method === 'POST' && JSON.parse(String(init.body)).description === 'Reviewed introduction.')).toBe(true))
  })

  it('combines multiple photos, removes selections, and saves the chosen recipe image', async () => {
    window.history.pushState({}, '', '/recipes/scan')
    const first = new File(['one'], 'page-one.jpg', { type: 'image/jpeg' })
    const second = new File(['two'], 'page-two.jpg', { type: 'image/jpeg' })
    const removed = new File(['three'], 'remove-me.jpg', { type: 'image/jpeg' })
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input)
      if (url.includes('/recipe-scans/preview')) return Promise.resolve(jsonResponse({ name: 'Chili', confidence: 0.9, description: 'From the book.', ingredients: init?.body === first ? ['2 onions'] : ['350 g beef'], instructions: init?.body === first ? ['Chop the onions.'] : ['Cook until ready.'], raw_text: 'Detected text', warnings: [] }))
      if (url.endsWith('/recipes') && init?.method === 'POST') return Promise.resolve(jsonResponse({ id: 999 }))
      if (url.endsWith('/recipes/999')) return Promise.resolve(jsonResponse({ id: 999, name: 'Chili', tags: [], ingredients: [], instructions: [], meal_types: [], recipe_types: [] }))
      if (url.endsWith('/999/image')) return Promise.resolve(jsonResponse({ id: 999 }))
      return Promise.resolve(authResponse(input) ?? jsonResponse([]))
    })
    render(<App />)
    const picker = await screen.findByLabelText('Recipe page photo')
    expect(picker).toHaveAttribute('multiple')
    fireEvent.change(picker, { target: { files: [first, second] } })
    fireEvent.change(screen.getByLabelText('Take another photo'), { target: { files: [removed] } })
    fireEvent.click(screen.getByRole('button', { name: 'Remove remove-me.jpg' }))
    expect(screen.queryByRole('button', { name: 'Remove remove-me.jpg' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /page-two.jpg/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Scan page' }))
    await screen.findByLabelText('Description')
    expect(screen.getByLabelText('Ingredients — one per line')).toHaveValue('2 onions\n350 g beef')
    fireEvent.click(screen.getByRole('button', { name: 'Dinner' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save scanned recipe' }))
    await waitFor(() => expect(fetch.mock.calls.some(([url, init]) => String(url).endsWith('/999/image') && init?.body === second)).toBe(true))
    expect(fetch.mock.calls.filter(([url]) => String(url).includes('/recipe-scans/preview'))).toHaveLength(2)
  })

  it('retains successful photos when another photo cannot be scanned', async () => {
    window.history.pushState({}, '', '/recipes/scan')
    const good = new File(['good'], 'good.jpg', { type: 'image/jpeg' })
    const bad = new File(['bad'], 'bad.jpg', { type: 'image/jpeg' })
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (String(input).includes('/recipe-scans/preview')) return Promise.resolve(init?.body === bad ? new Response(JSON.stringify({ detail: 'Unreadable image' }), { status: 422 }) : jsonResponse({ name: 'Chili', description: 'Still available.', ingredients: ['2 onions'], instructions: ['Cook.'], raw_text: 'Text', warnings: [] }))
      return Promise.resolve(authResponse(input) ?? jsonResponse([]))
    })
    render(<App />)
    fireEvent.change(await screen.findByLabelText('Recipe page photo'), { target: { files: [good, bad] } })
    fireEvent.click(screen.getByRole('button', { name: 'Scan page' }))
    expect(await screen.findByLabelText('Description')).toHaveValue('Still available.')
    expect(screen.getByRole('alert')).toHaveTextContent('bad.jpg')
  })

  it.each([false, true])('keeps food images out of recipe text with explicit photo-only selection %s', async (photoOnly) => {
    window.history.pushState({}, '', '/recipes/scan')
    const food = new File(['food'], 'food.jpg', { type: 'image/jpeg' })
    const page = new File(['page'], 'page.jpg', { type: 'image/jpeg' })
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (String(input).includes('/recipe-scans/preview')) return Promise.resolve(jsonResponse(init?.body === food ? { usable: false, name: 'Scanned recipe', ingredients: [], instructions: [], raw_text: 'Ed r + a', warnings: [] } : { usable: true, name: 'FAST FOOD PIZZA', ingredients: ['1 Chicken snack'], instructions: [], raw_text: 'INGREDIENTS', warnings: ['No instruction steps were detected.'] }))
      return Promise.resolve(authResponse(input) ?? jsonResponse([]))
    })
    render(<App />)
    fireEvent.change(await screen.findByLabelText('Recipe page photo'), { target: { files: [food, page] } })
    if (photoOnly) fireEvent.click(screen.getAllByRole('checkbox', { name: 'Read text from this photo' })[0])
    fireEvent.change(screen.getByLabelText('Recipe text language'), { target: { value: 'en' } })
    fireEvent.click(screen.getByRole('button', { name: 'Scan page' }))
    expect(await screen.findByLabelText('Recipe name')).toHaveValue('FAST FOOD PIZZA')
    expect(screen.getByText(/No cooking instructions were found/)).toBeInTheDocument()
    expect(screen.getByLabelText('Instructions — one per line')).toHaveValue('')
    const requests = fetch.mock.calls.filter(([url]) => String(url).includes('/recipe-scans/preview'))
    expect(requests).toHaveLength(photoOnly ? 1 : 2)
    expect(requests.every(([url]) => String(url).includes('language=en'))).toBe(true)
    expect(screen.getByRole('radio', { name: /food.jpg/ })).toBeChecked()
    if (!photoOnly) expect(screen.getByText(/These photos were kept as images only/)).toBeInTheDocument()
  })

  it('finds a saved meal with a typo and sends its name as a planning preference', async () => {
    window.history.pushState({}, '', '/planner?week=2027-03-15')
    const name = 'Smoky Burger with crispy onions and homemade sauce'
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      const auth = authResponse(input)
      if (auth) return Promise.resolve(auth)
      if (url.includes('/meal-plans/week/suggestions')) return Promise.resolve(jsonResponse({ options: [] }))
      if (url.includes('/meal-plans/week')) return Promise.resolve(jsonResponse({ entries: [], exclusions: [] }))
      if (url.endsWith('/recipes')) return Promise.resolve(jsonResponse([{ id: 23, name, tags: [], ingredients: [], meal_types: ['dinner'] }]))
      return Promise.resolve(jsonResponse([]))
    })
    render(<App />)
    const search = await screen.findByRole('searchbox', { name: 'Search meals, ingredients, cuisines, or styles' })
    fireEvent.change(search, { target: { value: 'bruger' } })
    fireEvent.click(screen.getByRole('button', { name: `+ ${name}` }))
    expect(screen.getByRole('button', { name: `${name} ×` })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Suggest my week' }))
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/v1/meal-plans/week/suggestions?week_start=2027-03-15', expect.objectContaining({ body: expect.stringContaining(JSON.stringify([name])) })))

  })

  it('applies planner allergen exclusions to the picker and requests review of filtered suggestions', async () => {
    window.history.pushState({}, '', '/planner?week=2027-03-15')
    const recipes = [
      { id: 23, name: 'Rice bowl', tags: [], ingredients: [], detected_allergens: ['sesame'] },
      { id: 24, name: 'Cream pasta', tags: [], ingredients: [], detected_allergens: ['gluten', 'milk'] },
    ]
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/family/settings')) return jsonResponse({ ...familySettings, planning_suggestion_mode: 'auto', enabled_meal_types: ['dinner'] })
      if (url.includes('/meal-plans/week/suggestions')) return jsonResponse({ options: [{
        id: 'option-1', suggestions: [{ meal_date: '2027-03-15', meal_type: 'dinner', recipe: recipes[0], reasons: [], is_leftover: false }],
      }] })
      if (url.includes('/meal-plans/week')) return jsonResponse({ entries: [], exclusions: [] })
      if (url.endsWith('/recipes')) return jsonResponse(recipes)
      return authResponse(input) ?? jsonResponse([])
    })
    render(<App />)
    const filters = within(await screen.findByRole('group', { name: 'Hide detected allergens' }))
    fireEvent.click(filters.getByRole('button', { name: 'Gluten' }))
    fireEvent.focus(screen.getByRole('combobox', { name: /^Monday dinner$/i }))
    expect(screen.getByRole('option', { name: 'Rice bowl' })).toBeVisible()
    expect(screen.queryByRole('option', { name: 'Cream pasta' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Suggest my week' }))
    expect(await screen.findByRole('button', { name: 'Apply suggestions' })).toBeEnabled()
    expect(screen.getByText(/Check the full ingredient list/)).toBeVisible()
    expect(fetch).toHaveBeenCalledWith('/api/v1/meal-plans/week/suggestions?week_start=2027-03-15', expect.objectContaining({ body: expect.stringContaining('"excluded_allergens":["gluten"]') }))
    expect(fetch.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(false)
  })

  it('offers a personal cooking timer melody to family members', async () => {
    window.history.pushState({}, '', '/family')
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(
      String(input).endsWith('/auth/me') ? jsonResponse({ ...account, role: 'viewer' }) : authResponse(input) ?? jsonResponse([]),
    ))
    render(<App />)
    const melody = await screen.findByRole('combobox', { name: 'Cooking timer melody' })
    expect(melody.closest('#personal-settings')).not.toBeNull()
    expect(within(melody).getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Nordic Morning Chime', 'Sunlit Woodland Timer', 'Seed Shaker Motif',
      'Royal Palace Cadence', 'Forrest Place', 'Jylland Chime',
    ])
    expect(screen.getByRole('button', { name: 'Play preview' })).toBeVisible()
  })

  it('lets a family viewer switch off their own meal-plan reminders and remembers the choice', async () => {
    window.history.pushState({}, '', '/family')
    let activeAccount = { ...account, role: 'viewer', meal_plan_reminders_enabled: true }
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/auth/me')) return jsonResponse(activeAccount)
      if (url.endsWith('/auth/me/preferences') && init?.method === 'PATCH') {
        activeAccount = { ...activeAccount, ...JSON.parse(String(init.body)) }
        return jsonResponse(activeAccount)
      }
      if (url.endsWith('/meal-plans/reminders')) return jsonResponse({
        enabled: activeAccount.meal_plan_reminders_enabled,
        weeks: activeAccount.meal_plan_reminders_enabled ? [{ week_start: '2026-12-07', missing_slots: 3 }] : [],
      })
      return authResponse(input) ?? jsonResponse([])
    })
    const { unmount } = render(<App />)
    const toggle = await screen.findByRole('checkbox', { name: 'Meal-plan reminders for me' })
    expect(toggle).toBeChecked()
    expect(await screen.findByText('Your upcoming meal plan needs attention')).toBeVisible()

    fireEvent.click(toggle)
    await waitFor(() => expect(toggle).not.toBeChecked())
    expect(fetch).toHaveBeenCalledWith('/api/v1/auth/me/preferences', expect.objectContaining({
      method: 'PATCH', body: JSON.stringify({ meal_plan_reminders_enabled: false }),
    }))
    expect(screen.queryByText('Your upcoming meal plan needs attention')).not.toBeInTheDocument()

    unmount()
    render(<App />)
    const restored = await screen.findByRole('checkbox', { name: 'Meal-plan reminders for me' })
    expect(restored).not.toBeChecked()
    fireEvent.click(restored)
    expect(await screen.findByText('Your upcoming meal plan needs attention')).toBeVisible()
  })

  it('refreshes the reminder banner after saving the household switch', async () => {
    window.history.pushState({}, '', '/family')
    let savedSettings = familySettings
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url.endsWith('/auth/family/settings')) {
        if (init?.method === 'PUT') savedSettings = JSON.parse(String(init.body))
        return jsonResponse(savedSettings)
      }
      if (url.endsWith('/meal-plans/reminders')) return jsonResponse({
        enabled: savedSettings.plan_reminders_enabled,
        weeks: savedSettings.plan_reminders_enabled ? [{ week_start: '2026-12-07', missing_slots: 3 }] : [],
      })
      return authResponse(input) ?? jsonResponse([])
    })
    render(<App />)
    expect(await screen.findByText('Your upcoming meal plan needs attention')).toBeVisible()
    const save = await screen.findByRole('button', { name: 'Save family options' })
    const familyOptions = document.getElementById('family-options')!
    fireEvent.click(within(familyOptions).getByRole('checkbox', { name: /Meal-plan reminders/ }))
    fireEvent.click(save)
    await waitFor(() => expect(screen.queryByText('Your upcoming meal plan needs attention')).not.toBeInTheDocument())
    expect(savedSettings.plan_reminders_enabled).toBe(false)
  })

  it.each(['lavender', 'terracotta', 'teal'])('saves and applies the %s personal palette in Family', async (theme) => {
    window.history.pushState({}, '', '/family')
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (String(input).endsWith('/auth/me/preferences') && init?.method === 'PATCH') {
        return Promise.resolve(jsonResponse({ ...account, ...JSON.parse(String(init.body)) }))
      }
      return Promise.resolve(authResponse(input) ?? jsonResponse([]))
    })
    render(<App />)
    const select = await screen.findByLabelText('Menu color')
    for (const name of ['Sage green', 'Ocean blue', 'Soft berry', 'Warm gold', 'Lavender purple', 'Terracotta orange', 'Deep teal']) {
      expect(within(select).getByRole('option', { name })).toBeInTheDocument()
    }
    fireEvent.change(select, { target: { value: theme } })
    await waitFor(() => expect(document.documentElement.dataset.accent).toBe(theme))
    expect(select).toHaveValue(theme)
    expect(fetch).toHaveBeenCalledWith('/api/v1/auth/me/preferences', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ accent_theme: theme }) }))
  })

  it.each(['lavender', 'terracotta', 'teal'])('restores the saved %s palette in dark mode after reopening', async (theme) => {
    window.history.pushState({}, '', '/family')
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(
      String(input).endsWith('/auth/me')
        ? jsonResponse({ ...account, accent_theme: theme, dark_mode: true })
        : authResponse(input) ?? jsonResponse([]),
    ))
    const view = render(<App />)
    expect(await screen.findByLabelText('Menu color')).toHaveValue(theme)
    await waitFor(() => {
      expect(document.documentElement.dataset.accent).toBe(theme)
      expect(document.documentElement.dataset.mode).toBe('dark')
    })
    view.unmount()
    render(<App />)
    expect(await screen.findByLabelText('Menu color')).toHaveValue(theme)
    await waitFor(() => {
      expect(document.documentElement.dataset.accent).toBe(theme)
      expect(document.documentElement.dataset.mode).toBe('dark')
    })
    expect(fetch.mock.calls.every(([, init]) => !init?.method || init.method === 'GET')).toBe(true)
  })

  it('keeps edits available after a failed save and cancels without another write', async () => {
    window.history.pushState({}, '', '/recipes/90/edit')
    const recipe = { id: 90, name: 'Keep this recipe', tags: [], meal_types: [], recipe_types: [], ingredients: [], instructions: [], owned_by_current_family: true }
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (String(input).endsWith('/recipes/90')) return Promise.resolve(init?.method === 'PUT'
        ? new Response(JSON.stringify({ detail: 'Save failed. Try again.' }), { status: 500 })
        : jsonResponse(recipe))
      return Promise.resolve(authResponse(input) ?? jsonResponse([]))
    })
    render(<App />)
    const name = await screen.findByLabelText('Name *')
    fireEvent.change(name, { target: { value: 'Unsaved name' } })
    for (let step = 0; step < 3; step++) fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Save failed. Try again.')
    expect(name).toHaveValue('Unsaved name')
    fireEvent.click(screen.getByRole('link', { name: '← Cancel' }))
    await screen.findByRole('heading', { name: 'Keep this recipe' })
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'PUT')).toHaveLength(1)
  })

  it('does not offer editing for a recipe owned by another family', async () => {
    window.history.pushState({}, '', '/recipes/91/edit')
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(String(input).endsWith('/recipes/91')
      ? jsonResponse({ id: 91, owned_by_current_family: false })
      : authResponse(input) ?? jsonResponse([])))
    render(<App />)
    await screen.findByRole('link', { name: 'All recipes' })
    expect(screen.queryByRole('heading', { name: 'Edit recipe' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Name *')).not.toBeInTheDocument()
  })

  it('opens the photo picker from the editor heading and uploads a chosen photo only on save', async () => {
    window.history.pushState({}, '', '/recipes/89/edit')
    const recipe = { id: 89, name: 'Carrot soup', image_url: null, tags: [], meal_types: ['dinner'],
      recipe_types: ['Dinner'], owned_by_current_family: true, ingredients: [], instructions: [] }
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(
      /\/recipes\/89(?:\/image)?$/.test(String(input)) ? jsonResponse(recipe) : authResponse(input) ?? jsonResponse([]),
    ))
    vi.stubGlobal('URL', class extends URL {
      static createObjectURL = vi.fn(() => 'blob:recipe-edit')
      static revokeObjectURL = vi.fn()
    })
    try {
      render(<App />)
      const camera = await screen.findByRole('button', { name: 'Add photo' })
      expect(camera.closest('.page-heading')).toContainElement(screen.getByRole('heading', { name: 'Edit recipe' }))
      expect(camera).toHaveAttribute('aria-expanded', 'false')
      expect(screen.queryByLabelText('Upload photo')).not.toBeInTheDocument()

      const next = () => screen.getByRole('button', { name: 'Continue' })
      fireEvent.click(next())
      fireEvent.click(camera)
      expect(camera).toHaveAttribute('aria-expanded', 'true')
      expect(screen.getByLabelText('Take photo')).toHaveAttribute('capture', 'environment')
      const photo = new File(['new photo'], 'soup.jpg', { type: 'image/jpeg' })
      fireEvent.change(screen.getByLabelText('Upload photo'), { target: { files: [photo] } })
      const usePhoto = await screen.findByRole('button', { name: 'Use photo' })
      expect(next()).toBeDisabled()
      fireEvent.click(usePhoto)
      await waitFor(() => expect(next()).toBeEnabled())
      expect(camera).toHaveAccessibleName('Replace photo')
      fireEvent.click(camera)
      expect(camera).toHaveAttribute('aria-expanded', 'false')
      expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/recipes/89/image'))).toBe(false)

      fireEvent.click(next())
      fireEvent.click(next())
      fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }))
      await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/v1/recipes/89/image', expect.objectContaining({
        method: 'POST', body: photo,
      })))
      await screen.findByRole('heading', { name: 'Carrot soup' })
    } finally {
      cleanup()
      vi.unstubAllGlobals()
    }
  })

  it('adds manual ingredients with picked units and supports ingredients with no measurement', async () => {
    window.history.pushState({}, '', '/recipes/new')
    let saved: { ingredients: unknown[] } | undefined
    const recipe = { id: 89, name: 'Milk rolls', tags: [], meal_types: ['dinner'], recipe_types: ['Dinner'], ingredients: [], instructions: [] }
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input).endsWith('/recipes') && init?.method === 'POST') {
        saved = JSON.parse(String(init.body))
        return jsonResponse(recipe)
      }
      if (String(input).endsWith('/recipes/89')) return jsonResponse(recipe)
      return authResponse(input) ?? jsonResponse([])
    })
    render(<App />)
    fireEvent.change(await screen.findByLabelText('Name *'), { target: { value: 'Milk rolls' } })
    await screen.findByRole('button', { name: 'Dinner Recipe type' })
    const next = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    next()
    const ingredient = screen.getByRole('textbox', { name: 'Ingredient' })
    const amount = screen.getByRole('textbox', { name: 'Amount' })
    const unit = screen.getByRole('combobox', { name: 'Unit' })
    expect(screen.getByRole('option', { name: 'Litres (l)' })).toBeInTheDocument()
    expect(screen.getByText('More details').closest('details')).not.toHaveAttribute('open')
    const section = screen.getByLabelText('Ingredient section (optional)')
    fireEvent.change(section, { target: { value: 'Dough' } })
    fireEvent.change(ingredient, { target: { value: 'Milk' } })
    fireEvent.change(amount, { target: { value: '250' } })
    fireEvent.change(unit, { target: { value: 'milliliter' } })
    fireEvent.click(screen.getByRole('button', { name: /Add ingredient/ }))
    expect(screen.getByText('250 ml Milk')).toBeVisible()
    expect(screen.getByRole('heading', { name: 'Dough' })).toBeVisible()
    expect(section).toHaveValue('Dough')

    fireEvent.change(ingredient, { target: { value: 'Yeast' } })
    fireEvent.change(amount, { target: { value: '2,5' } })
    fireEvent.change(unit, { target: { value: 'gram' } })
    fireEvent.click(screen.getByRole('button', { name: /Add ingredient/ }))
    fireEvent.change(section, { target: { value: 'Topping' } })
    fireEvent.change(ingredient, { target: { value: 'Salt to taste' } })
    next()
    fireEvent.change(screen.getByPlaceholderText('Describe this step'), { target: { value: 'Mix and bake.' } })
    next()
    fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }))
    await screen.findByRole('heading', { name: 'Milk rolls' })
    expect(saved?.ingredients).toEqual([
      expect.objectContaining({ raw_text: '250 ml Milk', ingredient_name: 'Milk', section: 'Dough', quantity: '250', unit: { name: 'milliliter', symbol: 'ml', dimension: 'volume' } }),
      expect.objectContaining({ raw_text: '2.5 g Yeast', ingredient_name: 'Yeast', section: 'Dough', quantity: '2.5', unit: { name: 'gram', symbol: 'g', dimension: 'mass' } }),
      expect.objectContaining({ raw_text: 'Salt to taste', ingredient_name: 'Salt to taste', section: 'Topping' }),
    ])
    expect(saved?.ingredients[2]).not.toHaveProperty('unit')
  })

  it('prefills a saved recipe, saves edits to the same recipe, and preserves ingredient metadata', async () => {
    window.history.pushState({}, '', '/recipes/88/edit')
    const customUnit = { name: 'bunch', symbol: 'bundt', dimension: 'count' }
    let recipe = { id: 88, name: 'Original soup', description: 'Original description', author: 'Chef', servings: '4', source_url: 'https://example.com/soup', image_url: '/api/v1/media/photo.jpg', tags: ['Soup'], meal_types: ['dinner'], recipe_types: ['Dinner'], owned_by_current_family: true, ingredients: [
      { id: 1, raw_text: '2 onions', section: 'Soup base', ingredient_name: 'onion', quantity: '2', quantity_max: '3', preparation: 'diced', notes: 'optional', unit: null },
      { id: 2, raw_text: '1 bunch of parsley', ingredient_name: 'parsley', quantity: '1', unit: customUnit },
    ], instructions: [{ id: 1, text: 'Cook gently.' }] }
    let saved: Record<string, unknown> | undefined
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      if (String(input).endsWith('/recipes/88')) {
        if (init?.method === 'PUT') { saved = JSON.parse(String(init.body)); recipe = { ...recipe, ...saved } }
        return Promise.resolve(jsonResponse(recipe))
      }
      return Promise.resolve(authResponse(input) ?? jsonResponse([]))
    })
    render(<App />)
    const name = await screen.findByLabelText('Name *')
    expect(name).toHaveValue('Original soup')
    expect(screen.getByRole('button', { name: 'Replace photo' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByLabelText('Description')).toHaveValue('Original description')
    fireEvent.change(name, { target: { value: 'Edited soup' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit ingredient 2 onions' }))
    expect(screen.getByRole('textbox', { name: 'Ingredient' })).toHaveValue('onion')
    const section = screen.getByLabelText('Ingredient section (optional)')
    expect(section).toHaveValue('Soup base')
    fireEvent.change(section, { target: { value: 'Stock' } })
    fireEvent.click(screen.getByText('More details'))
    fireEvent.change(screen.getByLabelText('Original text'), { target: { value: '2 diced onions' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.change(screen.getByDisplayValue('Cook gently.'), { target: { value: 'Simmer gently.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save recipe' }))
    await screen.findByRole('heading', { name: 'Edited soup' })
    expect(saved?.ingredients).toEqual([
      expect.objectContaining({ raw_text: '2 diced onions', section: 'Stock', quantity_max: '3', preparation: 'diced', notes: 'optional' }),
      expect.objectContaining({ raw_text: '1 bunch of parsley', ingredient_name: 'parsley', quantity: '1', unit: customUnit }),
    ])
    expect(saved?.instructions).toEqual([{ text: 'Simmer gently.' }])
    expect(saved).not.toHaveProperty('nutrition')
    expect(saved).not.toHaveProperty('image_url')
    expect(window.location.pathname).toBe('/recipes/88')
  })
  beforeEach(() => localStorage.setItem('madplanner:welcome:1:1', 'seen'))
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); window.history.pushState({}, '', '/') })

  it('collapses long recipe descriptions and restores the full original text on demand', async () => {
    const height = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(300)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100)
    const description = 'A delicious vegetable dinner with gnocchi. '.repeat(20) + 'The complete description ends here.'
    window.history.pushState({}, '', '/recipes/88')
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      if (String(input).endsWith('/recipes/88')) return Promise.resolve(jsonResponse({ id: 88, name: 'Gnocchi regression', description, tags: [], ingredients: [], instructions: [], meal_types: [], recipe_types: [] }))
      return Promise.resolve(authResponse(input) ?? jsonResponse([]))
    })
    render(<App />)
    const show = await screen.findByRole('button', { name: 'Read more' })
    expect(show).toHaveAttribute('aria-expanded', 'false')
    const paragraph = document.getElementById(show.getAttribute('aria-controls')!)!
    expect(paragraph).toHaveClass('recipe-description-text--collapsed')
    expect(paragraph.textContent).toBe(description)
    fireEvent.click(show)
    expect(screen.getByRole('button', { name: 'Read less' })).toHaveAttribute('aria-expanded', 'true')
    expect(paragraph.textContent).toBe(description)
    expect(paragraph).not.toHaveClass('recipe-description-text--collapsed')
    fireEvent.click(screen.getByRole('button', { name: 'Read less' }))
    expect(paragraph).toHaveClass('recipe-description-text--collapsed')
    expect(fetch.mock.calls.every(([, options]) => !options?.method || options.method === 'GET')).toBe(true)
    height.mockReturnValue(100)
    fireEvent(window, new Event('resize'))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Read more' })).not.toBeInTheDocument())
  })

  it.each(['A short introduction.', 'x'.repeat(320), null])('does not offer Show more for a short or missing description', async (description) => {
    window.history.pushState({}, '', '/recipes/89')
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => String(input).endsWith('/recipes/89')
      ? Promise.resolve(jsonResponse({ id: 89, name: 'Short description regression', description, tags: [], ingredients: [], instructions: [], meal_types: [], recipe_types: [] }))
      : Promise.resolve(authResponse(input) ?? jsonResponse([])))
    render(<App />)
    await screen.findByRole('heading', { name: 'Short description regression' })
    expect(screen.queryByRole('button', { name: 'Read more' })).not.toBeInTheDocument()
    if (description) expect(screen.getByText(description)).toBeInTheDocument()
  })

  it('requires typed confirmation for the selected family, resets on cancel, and preserves the dialog on failure', async () => {
    vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (this: HTMLDialogElement) { this.setAttribute('open', '') })
    window.history.pushState({}, '', '/admin')
    let attempts = 0
    let removed = false
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input)
      if (url.includes('/auth/me')) return Promise.resolve(jsonResponse({ ...account, is_system_admin: true }))
      if (url.endsWith('/admin/families/2') && init?.method === 'DELETE') {
        attempts += 1
        if (attempts === 1) return Promise.resolve(new Response(JSON.stringify({ detail: 'Deletion failed. Try again.' }), { status: 500, headers: { 'Content-Type': 'application/json' } }))
        removed = true
        return Promise.resolve(new Response(null, { status: 204 }))
      }
      if (url.endsWith('/admin/families')) return Promise.resolve(jsonResponse([{ id: 1, name: 'Test family', members: 1, recipes: 0 }, ...(removed ? [] : [{ id: 2, name: 'Other family', members: 2, recipes: 5 }])]))
      return Promise.resolve(authResponse(input) ?? jsonResponse([]))
    })
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Delete family' }))
    let dialog = screen.getByRole('dialog', { name: 'Delete the family “Other family”?' })
    expect(within(dialog).getByText(/permanently removed/)).toBeInTheDocument()
    let input = within(dialog).getByLabelText('Type delete to confirm permanent deletion.')
    const confirm = () => within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete family' })
    expect(confirm()).toBeDisabled()
    for (const value of ['DELETE', 'delete ', 'Other family']) {
      fireEvent.change(input, { target: { value } })
      expect(confirm()).toBeDisabled()
      fireEvent.submit(input.closest('form')!)
    }
    expect(attempts).toBe(0)
    fireEvent.change(input, { target: { value: 'delete' } })
    expect(confirm()).toBeEnabled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete family' }))
    dialog = screen.getByRole('dialog')
    input = within(dialog).getByLabelText('Type delete to confirm permanent deletion.')
    expect(input).toHaveValue('')
    fireEvent.change(input, { target: { value: 'delete' } })
    fireEvent.click(confirm())
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Deletion failed. Try again.')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.click(confirm())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(attempts).toBe(2)
    expect(fetch.mock.calls.filter(([, init]) => init?.method === 'DELETE').every(([url]) => String(url).endsWith('/admin/families/2'))).toBe(true)
  })

  it('shows unread answers on family links, marks them read, and keeps the reply in history', async () => {
    window.history.pushState({}, '', '/family')
    let item = { id: 71, content: 'Where is my planner?', category: 'improvement', status: 'done', is_question: true, answer: 'Open the Planner tab.\nChoose your week.', answered_at: '2026-10-19T12:00:00Z', answer_seen_at: null as string | null }
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      if (url.endsWith('/feedback/71/acknowledge')) { item = { ...item, answer_seen_at: '2026-10-19T12:01:00Z' }; return Promise.resolve(jsonResponse(item)) }
      if (url.endsWith('/auth/feedback')) return Promise.resolve(jsonResponse([item]))
      return Promise.resolve(authResponse(input) ?? jsonResponse([]))
    })
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Your question has been answered' })).toBeInTheDocument()
    expect(screen.getAllByLabelText('Unread answers: 1')).toHaveLength(2)
    expect(screen.getByText('Open the Planner tab. Choose your week.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mark as read' }))
    await waitFor(() => expect(screen.queryByLabelText('Unread answers: 1')).not.toBeInTheDocument())
    expect(screen.queryByRole('heading', { name: 'Your question has been answered' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Closed requests/ }))
    expect(screen.getByText('Open the Planner tab. Choose your week.')).toBeInTheDocument()
    expect(screen.getByText('Question')).toBeInTheDocument()
  })

  it('lets administrators classify and answer a question instead of copying it to Codex', async () => {
    window.history.pushState({}, '', '/admin')
    let item = { id: 72, content: 'How do I add a recipe?', category: 'feature', status: 'approved', is_question: false, answer: null as string | null, submitted_by: 'Member', family_name: 'Family', created_at: '2026-10-19T12:00:00Z' }
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input)
      if (url.includes('/auth/me')) return Promise.resolve(jsonResponse({ ...account, is_system_admin: true }))
      if (url.endsWith('/admin/feedback/72/answer')) { const data = JSON.parse(String(init?.body)); item = { ...item, is_question: true, status: data.answer ? 'done' : 'pending', answer: data.answer ?? null }; return Promise.resolve(jsonResponse(item)) }
      if (url.endsWith('/admin/feedback')) return Promise.resolve(jsonResponse([item]))
      return Promise.resolve(authResponse(input) ?? jsonResponse([]))
    })
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Mark as question' }))
    const answer = await screen.findByLabelText('Administrator answer')
    expect(screen.queryByRole('button', { name: 'Copy for Codex' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send answer' })).toBeDisabled()
    fireEvent.change(answer, { target: { value: 'Use Add recipe.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send answer' }))
    await waitFor(() => expect(fetch.mock.calls.some(([url, init]) => String(url).endsWith('/72/answer') && init?.body === JSON.stringify({ answer: 'Use Add recipe.' }))).toBe(true))
  })

  it('shows the calendar release and categorized changelog in Updates', async () => {
    window.history.pushState({}, '', '/updates')
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(authResponse(input) ?? jsonResponse([])))
    render(<App />)
    expect(await screen.findByRole('heading', { name: `Plain Food ${currentVersion}` })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { name: 'Improvements' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('heading', { name: 'Bug fixes' }).length).toBeGreaterThan(0)
    expect(screen.getByText(releases[0].period)).toBeInTheDocument()
    expect(screen.getByText('November 2026, week 4')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Plain Food 0.2.5' })).toBeInTheDocument()
  })

  it.each([['bug', 'Bug fixes'], ['feature', 'Features'], ['improvement', 'Improvements']])('copies approved %s feedback for manual development without contacting the retired worker', async (category, heading) => {
    window.history.pushState({}, '', '/admin')
    const copy = vi.spyOn(clipboard, 'copyText').mockResolvedValue(true)
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      if (url.includes('/auth/me')) return Promise.resolve(jsonResponse({ ...account, is_system_admin: true }))
      if (url.endsWith('/admin/feedback')) return Promise.resolve(jsonResponse([{ id: 1, category, content: 'Approved category regression', status: 'approved', submitted_by: 'Owner', family_name: 'Family', created_at: '2026-10-18T12:00:00Z' }]))
      return Promise.resolve(authResponse(input) ?? jsonResponse([]))
    })
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: 'Copy for Codex' }))
    await waitFor(() => expect(copy).toHaveBeenCalledTimes(1))
    expect(copy.mock.calls[0][0]).toContain(`Request type: ${category}`)
    expect(copy.mock.calls[0][0]).toContain(`### ${heading}`)
    expect(screen.getByRole('button', { name: 'Mark as done' })).toBeVisible()
    expect(screen.queryByRole('heading', { name: 'Implementation workspace' })).not.toBeInTheDocument()
    expect(fetch.mock.calls.some(([url]) => /\/implementations|\/preview-version\.json/.test(String(url)))).toBe(false)
    const groupButton = screen.getAllByRole('button', { name: 'Copy group for Codex' }).find((button) => !(button as HTMLButtonElement).disabled)!
    fireEvent.click(groupButton)
    await waitFor(() => expect(copy).toHaveBeenCalledTimes(2))
    expect(copy.mock.calls[1][0]).toContain(`### ${heading}`)
  })

  it('shows first-owner setup when no account exists', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      if (url.includes('/auth/status')) return Promise.resolve(jsonResponse({ setup_required: true }))
      if (url.includes('/auth/setup')) return Promise.resolve(jsonResponse(account))
      return Promise.resolve(jsonResponse([]))
    })
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Create your family.' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Owner' } })
    fireEvent.change(screen.getByLabelText('Family name'), { target: { value: 'Test family' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'owner@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-password-123' } })
    expect(screen.getByRole('radio', { name: /Start with example recipes/ })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Create family' }))

    expect(await screen.findByRole('heading', { name: 'Recipes' })).toBeInTheDocument()
  })

  it('shows login when the browser has no active session', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      if (url.includes('/auth/status')) return Promise.resolve(jsonResponse({ setup_required: false }))
      if (url.includes('/auth/me')) return Promise.resolve(new Response(JSON.stringify({ detail: 'Authentication required' }), { status: 401, headers: { 'Content-Type': 'application/json' } }))
      if (url.includes('/auth/login')) return Promise.resolve(jsonResponse(account))
      return Promise.resolve(jsonResponse([]))
    })
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Welcome back.' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'owner@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'test-password-123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('heading', { name: 'Recipes' })).toBeInTheDocument()
  })

  it('lets the owner create a family invitation link', async () => {
    window.history.pushState({}, '', '/family')
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      const auth = authResponse(input)
      if (auth) return Promise.resolve(auth)
      if (url.includes('/family/members')) return Promise.resolve(jsonResponse([{ id: 1, email: 'owner@example.com', display_name: 'Owner', role: 'owner' }]))
      if (url.includes('/family/invitations')) return Promise.resolve(jsonResponse({ token: 'private-token', family_name: 'Test family', intended_email: 'member@example.com', expires_at: '', role: 'editor' }))
      return Promise.resolve(jsonResponse([]))
    })
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Test family' })).toBeInTheDocument()
    expect(await screen.findByLabelText('People in the household')).toHaveValue(2)
    expect(screen.getByRole('button', { name: 'Save family options' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'member@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create invitation' }))

    expect(await screen.findByLabelText('Invitation link')).toHaveValue('http://localhost:3000/invite/private-token')
  })

  it.each(['expire', 'dismiss'])('hides completed notices on %s while preserving closed history', async (action) => {
    window.history.pushState({}, '', '/family')
    const now = Date.now()
    const item = { id: 99, content: 'Recently completed suggestion', category: 'improvement', status: 'done', completed_at: new Date(now - 5 * 86400000 + 10000).toISOString(), completion_seen_at: null }
    const old = { ...item, id: 100, content: 'Old completed suggestion', completed_at: new Date(now - 6 * 86400000).toISOString() }
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      if (url.endsWith('/feedback/99/acknowledge')) return Promise.resolve(jsonResponse({ ...item, completion_seen_at: new Date().toISOString() }))
      if (url.endsWith('/auth/feedback')) return Promise.resolve(jsonResponse([item, old]))
      return Promise.resolve(authResponse(input) ?? jsonResponse([]))
    })
    if (action === 'expire') vi.useFakeTimers()
    await act(async () => { render(<App />) })
    expect(screen.getByText(item.content)).toBeInTheDocument()
    expect(screen.queryByText(old.content)).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument()
    if (action === 'dismiss') {
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
      await waitFor(() => expect(screen.queryByText(item.content)).not.toBeInTheDocument())
      expect(fetch.mock.calls.some(([url]) => String(url).endsWith('/feedback/99/acknowledge'))).toBe(true)
    } else {
      await act(async () => { await vi.advanceTimersByTimeAsync(10001) })
      expect(screen.queryByText(item.content)).not.toBeInTheDocument()
      expect(fetch.mock.calls.some(([, init]) => init?.method && init.method !== 'GET')).toBe(false)
    }
    fireEvent.click(screen.getByRole('button', { name: 'Closed requests (2)' }))
    expect(screen.getByText(item.content)).toBeInTheDocument()
    expect(screen.getByText(old.content)).toBeInTheDocument()
  })

  it('separates open and closed personal requests', async () => {
    window.history.pushState({}, '', '/family')
    const feedback = [
      { id: 1, content: 'Open planner request', category: 'feature', status: 'approved', family_name: 'Test family', submitted_by: 'Owner', created_at: '2026-09-24T10:00:00Z', reviewed_at: null, completed_at: null, completion_seen_at: null, attachment_url: null, attachment_name: null, attachment_content_type: null },
      { id: 2, content: 'Closed grocery request', category: 'improvement', status: 'done', family_name: 'Test family', submitted_by: 'Owner', created_at: '2026-09-23T10:00:00Z', reviewed_at: '2026-09-24T10:00:00Z', completed_at: '2026-09-24T10:00:00Z', completion_seen_at: '2026-09-24T11:00:00Z', attachment_url: null, attachment_name: null, attachment_content_type: null },
    ]
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      const auth = authResponse(input)
      if (auth) return Promise.resolve(auth)
      if (url.endsWith('/auth/feedback')) return Promise.resolve(jsonResponse(feedback))
      if (url.includes('/family/members')) return Promise.resolve(jsonResponse([{ id: 1, email: 'owner@example.com', display_name: 'Owner', role: 'owner' }]))
      return Promise.resolve(jsonResponse([]))
    })
    render(<App />)

    expect(await screen.findByText('Open planner request')).toBeInTheDocument()
    expect(screen.queryByText('Closed grocery request')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Closed requests (1)' }))
    expect(screen.getByText('Closed grocery request')).toBeInTheDocument()
    expect(screen.queryByText('Open planner request')).not.toBeInTheDocument()
  })

  it('lets an invited person join the shared family', async () => {
    window.history.pushState({}, '', '/invite/private-token')
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      if (url.includes('/auth/status')) return Promise.resolve(jsonResponse({ setup_required: false }))
      if (url.includes('/auth/me')) return Promise.resolve(new Response(JSON.stringify({ detail: 'Authentication required' }), { status: 401, headers: { 'Content-Type': 'application/json' } }))
      if (url.endsWith('/invitations/private-token')) return Promise.resolve(jsonResponse({ family_name: 'Test family', intended_email: 'member@example.com', expires_at: '', role: 'editor' }))
      if (url.includes('/accept')) return Promise.resolve(jsonResponse({ ...account, id: 2, email: 'member@example.com', display_name: 'Member', role: 'editor' }))
      return Promise.resolve(jsonResponse([]))
    })
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Join family Test family.' })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Member' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'member-password-123' } })
    fireEvent.click(screen.getByRole('button', { name: 'Join family' }))

    expect(await screen.findByRole('heading', { name: 'Recipes' })).toBeInTheDocument()
  })

  it('shows owner controls for family logins and invitations', async () => {
    window.history.pushState({}, '', '/admin')
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      const auth = authResponse(input)
      if (auth) return Promise.resolve(auth)
      if (url.includes('/family/members')) return Promise.resolve(jsonResponse([
        { id: 1, email: 'owner@example.com', display_name: 'Owner', role: 'owner', active_sessions: 1 },
        { id: 2, email: 'member@example.com', display_name: 'Member', role: 'editor', active_sessions: 2 },
      ]))
      if (url.includes('/admin/invitations')) return Promise.resolve(jsonResponse([{ id: 4, intended_email: 'pending@example.com', expires_at: '2026-08-27T12:00:00Z', role: 'viewer' }]))
      return Promise.resolve(jsonResponse([]))
    })
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Manage access.' })).toBeInTheDocument()
    expect(await screen.findByText('member@example.com · 2 active logins')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out everywhere' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remove access' })).toBeInTheDocument()
    expect(screen.getByLabelText('Member Permission')).toHaveValue('editor')
    expect(screen.getByText('pending@example.com')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Revoke invitation' })).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: 'Admin' })).toHaveLength(2)
  })

  it('shows the empty recipe collection and API status', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(authResponse(input) ?? jsonResponse([])))
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Recipes' })).toBeInTheDocument()
    expect(await screen.findByText('Your collection is ready')).toBeInTheDocument()
    expect(await screen.findByText('Owner · Test family')).toBeInTheDocument()
  })

  it('keeps recipe cards short and preserves the full information in the recipe', async () => {
    const recipe = {
      id: 4, name: 'Onion soup', description: 'A warming soup.', image_url: '/media/onion-soup.jpg',
      servings: '4', preparation_time_minutes: 10, cooking_time_minutes: 30, total_time_minutes: 40,
      cuisine: 'French', category: 'Dinner', tags: ['Comfort food'], recipe_types: ['Starter', 'Lunch', 'Dinner'],
      family_rating: 4, rating_count: 1, owned_by_current_family: true,
      nutrition: { calories: 350 }, ingredients: [], instructions: [], meal_types: [],
    }
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(
      authResponse(input) ?? jsonResponse(String(input).endsWith('/recipes/4') ? recipe : [recipe])
    ))
    render(<App />)
    const card = await screen.findByRole('link', { name: /Onion soup/ })
    expect(card.querySelector('img')).toHaveAttribute('src', '/media/onion-soup.jpg')
    for (const text of ['Onion soup', 'Starter', 'Lunch']) expect(within(card).getByText(text)).toBeVisible()
    for (const text of ['A warming soup.', '40 min', '350 kcal', 'Comfort food']) {
      expect(within(card).queryByText(text)).not.toBeInTheDocument()
    }
    expect(within(card).queryByText(/rating/i)).not.toBeInTheDocument()
    expect(within(card).queryByText('Dinner')).not.toBeInTheDocument()

    const shortcuts = within(screen.getByRole('group', { name: 'Recipe type' }))
    fireEvent.click(shortcuts.getByRole('button', { name: 'Dinner' }))
    expect(within(card).getByText('Dinner')).toBeVisible()
    expect(within(card).queryByText('Lunch')).not.toBeInTheDocument()

    fireEvent.click(card)
    expect(await screen.findByText('A warming soup.')).toBeVisible()
    expect(screen.getByText('10 min')).toBeVisible()
    expect(screen.getByText('40 min')).toBeVisible()
  })

  it('filters the recipe library by search text', async () => {
    const recipes = [
      { id: 1, name: 'Onion soup', description: 'Warm', image_url: null, source_url: null, author: null, servings: '4', preparation_time_minutes: null, cooking_time_minutes: null, total_time_minutes: 40, cuisine: 'French', category: 'Dinner', tags: ['Comfort food'], ingredients: [], instructions: [], created_at: '', updated_at: '' },
      { id: 2, name: 'Berry bowl', description: 'Fresh', image_url: null, source_url: null, author: null, servings: '2', preparation_time_minutes: null, cooking_time_minutes: null, total_time_minutes: 5, cuisine: null, category: 'Breakfast', tags: ['Quick'], ingredients: [], instructions: [], created_at: '', updated_at: '' },
    ]
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(authResponse(input) ?? jsonResponse(recipes)))
    render(<App />)
    await screen.findByRole('heading', { name: 'Onion soup' })

    fireEvent.change(screen.getByLabelText('Search recipes'), { target: { value: 'berry' } })

    expect(screen.queryByRole('heading', { name: 'Onion soup' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Berry bowl' })).toBeInTheDocument()
    expect(screen.getByText('1 recipe')).toBeInTheDocument()
  })

  it('filters recipes by rating and calories ranges', async () => {
    const recipes = [
      { id: 1, name: 'Light favorite', description: 'Fresh', image_url: null, source_url: null, author: null, servings: '4', preparation_time_minutes: null, cooking_time_minutes: null, total_time_minutes: 20, cuisine: 'Nordic', category: 'Dinner', nutrition: { calories: 350 }, family_rating: 4, rating_count: 2, owned_by_current_family: true, tags: [], recipe_types: [], ingredients: [], instructions: [], created_at: '', updated_at: '' },
      { id: 2, name: 'Rich classic', description: 'Rich', image_url: null, source_url: null, author: null, servings: '4', preparation_time_minutes: null, cooking_time_minutes: null, total_time_minutes: 40, cuisine: 'French', category: 'Dinner', nutrition: { calories: 850 }, family_rating: 2, rating_count: 1, owned_by_current_family: true, tags: [], recipe_types: [], ingredients: [], instructions: [], created_at: '', updated_at: '' },
      { id: 3, name: 'Shared five-star meal', description: 'Shared', image_url: null, source_url: null, author: null, servings: '4', preparation_time_minutes: null, cooking_time_minutes: null, total_time_minutes: 30, cuisine: 'Italian', category: 'Dinner', nutrition: { calories: 450 }, family_rating: 5, rating_count: 8, owned_by_current_family: false, tags: [], recipe_types: [], ingredients: [], instructions: [], created_at: '', updated_at: '' },
    ]
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(authResponse(input) ?? jsonResponse(recipes)))
    render(<App />)
    await screen.findByRole('heading', { name: 'Light favorite' })

    fireEvent.change(screen.getByLabelText('Family rating range minimum'), { target: { value: '3' } })
    expect(screen.getByRole('heading', { name: 'Light favorite' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Rich classic' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Shared five-star meal' })).not.toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Calories per serving maximum'), { target: { value: '300' } })
    expect(screen.getByText('No matching recipes')).toBeInTheDocument()
  })

  it('shows the manual recipe form', async () => {
    window.history.pushState({}, '', '/recipes/new')
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(authResponse(input) ?? jsonResponse({ status: 'ok' })))
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Add a recipe' })).toBeInTheDocument()
    expect(screen.getByLabelText('Name *')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Recipe creation progress' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'dinner' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'breakfast' })).toHaveAttribute('aria-pressed', 'false')
  })

  it('shows seven days of meal planning slots', async () => {
    window.history.pushState({}, '', '/planner')
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      const auth = authResponse(input)
      if (auth) return Promise.resolve(auth)
      if (url.includes('/meal-plans/week')) return Promise.resolve(jsonResponse({ week_start: '2026-08-17', week_end: '2026-08-23', entries: [] }))
      return Promise.resolve(jsonResponse([{ id: 1, name: 'Pasta', image_url: null, tags: ['Quick', 'Vegetarian'], ingredients: [], instructions: [] }]))
    })
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Plan your week' })).toBeInTheDocument()
    expect(await screen.findByLabelText('Monday dinner')).toBeInTheDocument()
    expect(screen.getByLabelText('Sunday breakfast')).toBeInTheDocument()
    expect(screen.getAllByRole('combobox')).toHaveLength(22)
    expect(screen.getByRole('button', { name: 'Suggest my week' })).toBeInTheDocument()
    expect(screen.getByText('2 people · Leftovers enabled · Change these in Family.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '+ Quick' }))
    fireEvent.click(screen.getByRole('button', { name: '+ Vegetarian' }))
    expect(screen.getByRole('button', { name: 'Quick ×' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vegetarian ×' })).toBeInTheDocument()
  })

  it('shows a generated weekly grocery checklist', async () => {
    window.history.pushState({}, '', '/grocery-list?week=2026-08-17')
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => Promise.resolve(authResponse(input) ?? jsonResponse({ week_start: '2026-08-17', week_end: '2026-08-23', planned_meals: 2, items: [{ id: 1, key: 'entry:1', name: 'pasta', category: 'Other', quantity: '600', quantity_max: null, unit: { name: 'gram', symbol: 'g', dimension: 'mass' }, recipe_names: ['Simple pasta'], raw_texts: ['200 g pasta'], origin: 'generated', purchased_at: null }], history: [] })))
    render(<App />)

    expect(await screen.findByRole('heading', { name: /Shop once/ })).toBeInTheDocument()
    expect(await screen.findByText('600 g')).toBeInTheDocument()
    expect(screen.getByText('pasta')).toBeInTheDocument()
    expect(screen.getByRole('checkbox')).toBeInTheDocument()
  })
})

describe('import normalization', () => {
  it('extracts numeric servings from localized recipe text', () => {
    expect(parseServingCount('4 personer')).toBe('4')
    expect(parseServingCount('2,5 portioner')).toBe('2.5')
    expect(parseServingCount(null)).toBeUndefined()
  })

  it('infers allowed meal types from imported categories', () => {
    expect(inferMealTypes('Morgenmad, Brunch')).toEqual(['breakfast'])
    expect(inferMealTypes('Frokost, Aftensmad')).toEqual(['lunch', 'dinner'])
    expect(inferMealTypes(null)).toEqual([])
  })
})
