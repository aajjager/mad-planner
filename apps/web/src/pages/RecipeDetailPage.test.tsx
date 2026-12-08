import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { guideCopy } from '../components/welcomeGuideContent'
import { RecipeTimerMelodySetting, RecipeTimerProvider } from '../components/RecipeTimer'
import { RecipeDetailPage } from './RecipeDetailPage'
import type { Allergen } from '../utils/recipeAllergens'
import * as push from '../push'

const auth = vi.hoisted(() => ({ role: 'owner', notifications: false }))
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ account: { id: 1, family_id: 2, role: auth.role, locale: 'en', show_nutrition: false, browser_notifications_enabled: auth.notifications } }) }))

afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); auth.role = 'owner'; auth.notifications = false })

function openRecipe({ own = true, failSaving = false, cooking = false, privateRecipe = false, instruction = 'Simmer until tender.', nextInstruction = '', imported = false, detected = [] as Allergen[] } = {}) {
  const recipe = { id: 1, name: 'Lemon cordial', owned_by_current_family: own, tags: ['Lemon'], meal_types: ['lunch'],
    recipe_types: ['Dinner'], ingredients: [], detected_allergens: detected, instructions: [{ id: 2, position: 1, text: instruction }],
    preparation_time_minutes: null, cooking_time_minutes: null, is_public: !privateRecipe && !imported, imported_from_public: imported }
  if (nextInstruction) recipe.instructions.push({ id: 3, position: 2, text: nextInstruction })
  const requests = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    if (url.startsWith('/timer-sounds/')) return new Response(url)
    if (url.endsWith('/recipes/1/visibility') && init?.method === 'PUT') {
      if (failSaving) return Response.json({ detail: 'Could not save' }, { status: 422 })
      recipe.is_public = JSON.parse(String(init.body)).is_public
      return Response.json(recipe)
    }
    if (url.endsWith('/recipes/1/recipe-types') && init?.method === 'PATCH') {
      if (failSaving) return Response.json({ detail: 'Could not save' }, { status: 422 })
      recipe.recipe_types = JSON.parse(String(init.body)).recipe_types
      return Response.json(recipe)
    }
    if (url.endsWith('/family/recipe-types')) return Response.json([{ id: 1, name: 'Dinner' }, { id: 2, name: 'Beverages' }, { id: 3, name: 'Bread' }])
    if (url.endsWith('/family/settings')) return Response.json({ cooking_mode_enabled: cooking })
    if (url.endsWith('/recipes/1')) return Response.json(recipe)
    throw Error('Unexpected request ' + url)
  })
  render(<MemoryRouter initialEntries={['/recipes/1']}><RecipeTimerProvider><Routes><Route path="/recipes/:recipeId" element={<RecipeDetailPage />} /></Routes></RecipeTimerProvider></MemoryRouter>)
  return requests
}

it('shows possible allergens and label guidance in recipe detail and cooking mode', async () => {
  openRecipe({ cooking: true, detected: ['milk', 'eggs'] })
  const matches = await screen.findByRole('list', { name: 'Possible allergens' })
  expect(matches).toHaveTextContent('Milk / lactose')
  expect(matches).toHaveTextContent('Eggs')
  expect(screen.getByText(/Check the full ingredient list/)).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Start cooking' }))
  expect(screen.getByRole('list', { name: 'Possible allergens' })).toHaveTextContent('Eggs')
})

it('explains the private imported copy and keeps editing available', async () => {
  openRecipe({ imported: true })
  expect(await screen.findByText('Private copy from Public recipes. Your edits are saved to this copy.')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Edit recipe' })).toBeVisible()
  fireEvent.click(screen.getByText('Recipe options'))
  expect(screen.queryByLabelText(/Keep this recipe private/)).not.toBeInTheDocument()
})

function mockTimerAudio() {
  const started = vi.fn<(url: string) => void>()
  const stopped = vi.fn()
  let current: { onended: (() => void) | null } | undefined
  const resume = vi.fn(async () => { audioState = 'running' })
  let audioState = 'suspended'
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => new Response(String(input)))
  vi.stubGlobal('AudioContext', class {
    get state() { return audioState }
    currentTime = 0
    resume = resume
    close = vi.fn(async () => {})
    async decodeAudioData(bytes: ArrayBuffer) { return new TextDecoder().decode(bytes) }
    createBufferSource() {
      const source = {
        buffer: '',
        onended: null as (() => void) | null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: () => { current = source; started(source.buffer) },
        stop: stopped,
      }
      return source
    }
  })

  return { started, stopped, resume, endPlayback: () => current?.onended?.() }
}

it('keeps step timers independent and waits 10 seconds after the MP3 ends before replaying', async () => {
  const { started, resume, endPlayback } = mockTimerAudio()
  openRecipe({ cooking: true, instruction: 'Simmer for 10 seconds.', nextInstruction: 'Rest for 60 seconds.' })
  const time = await screen.findByRole('button', { name: /10 seconds.*start timer/i })
  expect(time.parentElement).toHaveTextContent('Simmer for 10 seconds.')
  expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  vi.useFakeTimers()
  fireEvent.click(time)
  fireEvent.click(screen.getByRole('button', { name: /60 seconds.*start timer/i }))
  expect(resume).toHaveBeenCalledOnce()
  const firstTimer = screen.getByRole('timer', { name: 'Step 1 · Lemon cordial' })
  const secondTimer = screen.getByRole('timer', { name: 'Step 2 · Lemon cordial' })
  expect(firstTimer).toHaveTextContent('0:10')
  expect(secondTimer).toHaveTextContent('1:00')
  fireEvent.click(screen.getByRole('button', { name: 'Start cooking' }))
  expect(screen.getByRole('button', { name: /10 seconds.*start timer/i })).toBeVisible()
  await act(() => vi.advanceTimersByTimeAsync(2000))
  expect(firstTimer).toHaveTextContent('0:08')
  expect(secondTimer).toHaveTextContent('0:58')

  await act(async () => {
    vi.setSystemTime(Date.now() + 12000)
    document.dispatchEvent(new Event('visibilitychange'))
  })
  expect(firstTimer).toHaveTextContent('Time’s up')
  expect(secondTimer).toHaveTextContent('0:46')
  expect(screen.getByRole('status')).toHaveTextContent('Time’s up · Step 1 · Lemon cordial')
  expect(started).toHaveBeenCalledExactlyOnceWith('/timer-sounds/nordic-morning-chime.mp3')
  await act(() => vi.advanceTimersByTimeAsync(11000))
  expect(started).toHaveBeenCalledTimes(1)
  endPlayback()
  await act(() => vi.advanceTimersByTimeAsync(9999))
  expect(started).toHaveBeenCalledTimes(1)
  await act(() => vi.advanceTimersByTimeAsync(1))
  expect(started).toHaveBeenCalledTimes(2)

  await act(async () => {
    vi.setSystemTime(Date.now() + 60000)
    document.dispatchEvent(new Event('visibilitychange'))
  })
  expect(secondTimer).toHaveTextContent('Time’s up')
  fireEvent.click(screen.getByRole('button', { name: /Dismiss timer · Step 1/ }))
  expect(firstTimer).not.toBeInTheDocument()
  endPlayback()
  await act(() => vi.advanceTimersByTimeAsync(10000))
  expect(started).toHaveBeenCalledTimes(3)
  endPlayback()
  fireEvent.click(screen.getByRole('button', { name: /Dismiss timer · Step 2/ }))
  expect(screen.queryByRole('timer')).not.toBeInTheDocument()
  await act(() => vi.advanceTimersByTimeAsync(11000))
  expect(started).toHaveBeenCalledTimes(3)
})

it.each([
  ['bells', 'Sunlit Woodland Timer', 'sunlit-woodland-timer.mp3'],
  ['royal-palace', 'Royal Palace Cadence', 'royal-palace-cadence.mp3'],
  ['forrest-place', 'Forrest Place', 'forrest-place.mp3'],
  ['jylland-chime', 'Jylland Chime', 'jylland-chime.mp3'],
])('previews and remembers %s and stops the alarm on dismissal', async (value, label, file) => {
  const { started, stopped } = mockTimerAudio()
  const { unmount } = render(<RecipeTimerProvider><RecipeTimerMelodySetting /></RecipeTimerProvider>)
  const choice = screen.getByRole('combobox', { name: 'Cooking timer melody' })
  expect(choice).toHaveValue('morning')
  expect(screen.getByRole('option', { name: label })).toHaveValue(value)
  fireEvent.change(choice, { target: { value } })
  fireEvent.click(screen.getByRole('button', { name: 'Play preview' }))
  await waitFor(() => expect(started).toHaveBeenCalledExactlyOnceWith(`/timer-sounds/${file}`))
  unmount()
  stopped.mockClear()

  openRecipe({ instruction: 'Simmer for 2 seconds.' })
  const time = await screen.findByRole('button', { name: /2 seconds.*start timer/i })
  vi.useFakeTimers()
  fireEvent.click(time)
  await act(() => vi.advanceTimersByTimeAsync(2200))
  expect(started).toHaveBeenCalledTimes(2)
  expect(started).toHaveBeenLastCalledWith(`/timer-sounds/${file}`)
  fireEvent.click(screen.getByRole('button', { name: /Dismiss timer · Step 1/ }))
  expect(stopped).toHaveBeenCalledOnce()
})

it('starts in Cooking mode without audio and lets the cook cancel the countdown', async () => {
  vi.stubGlobal('AudioContext', undefined)
  openRecipe({ cooking: true, instruction: 'Rest for 10–12 minutes.' })
  fireEvent.click(await screen.findByRole('button', { name: 'Start cooking' }))
  fireEvent.click(screen.getByRole('button', { name: /10–12 minutes.*start timer.*10:00/i }))
  expect(screen.getByRole('timer')).toHaveTextContent('10:00')
  fireEvent.click(screen.getByRole('button', { name: /Cancel timer · Step 1/ }))
  expect(screen.queryByRole('timer')).not.toBeInTheDocument()
})

it('adds a minute and edits the exact time without changing another countdown', async () => {
  vi.stubGlobal('AudioContext', undefined)
  openRecipe({ instruction: 'Simmer for 10 seconds.', nextInstruction: 'Rest for 60 seconds.' })
  const start = await screen.findByRole('button', { name: /10 seconds.*start timer/i })
  vi.useFakeTimers()
  fireEvent.click(start)
  fireEvent.click(screen.getByRole('button', { name: /60 seconds.*start timer/i }))
  const first = screen.getByRole('timer', { name: 'Step 1 · Lemon cordial' })
  const second = screen.getByRole('timer', { name: 'Step 2 · Lemon cordial' })
  await act(() => vi.advanceTimersByTimeAsync(2000))

  fireEvent.click(screen.getByRole('button', { name: '+1 min · Step 1 · Lemon cordial' }))
  expect(first).toHaveTextContent('1:08')
  expect(second).toHaveTextContent('0:58')
  const edit = screen.getByRole('button', { name: 'Edit · Step 1 · Lemon cordial' })
  fireEvent.click(edit)
  const input = screen.getByRole('textbox', { name: 'Remaining time (m:ss)' })
  expect(input).toHaveValue('1:08')
  fireEvent.change(input, { target: { value: '0:00' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(input).toHaveAttribute('aria-invalid', 'true')
  expect(first).toHaveTextContent('1:08')
  fireEvent.change(input, { target: { value: '2:30' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(edit).toHaveFocus()
  expect(first).toHaveTextContent('2:30')
  expect(second).toHaveTextContent('0:58')

  await act(() => vi.advanceTimersByTimeAsync(58_000))
  expect(second).toHaveTextContent('Time’s up')
  fireEvent.click(screen.getByRole('button', { name: '+1 min · Step 2 · Lemon cordial' }))
  expect(second).toHaveTextContent('1:00')
  expect(first).toHaveTextContent('1:32')
})

it('updates the same background alert after rapid changes and cancels it on dismissal', async () => {
  auth.notifications = true
  vi.stubGlobal('AudioContext', undefined)
  let resolveInitial: (id: string) => void = () => {}
  const initial = new Promise<string>((resolve) => { resolveInitial = resolve })
  const schedule = vi.spyOn(push, 'scheduleRecipeTimerAlert').mockReturnValueOnce(initial).mockResolvedValue('scheduled-alert')
  const cancel = vi.spyOn(push, 'cancelRecipeTimerAlert').mockResolvedValue(undefined)
  openRecipe({ instruction: 'Simmer for 10 seconds.' })
  const start = await screen.findByRole('button', { name: /10 seconds.*start timer/i })
  vi.useFakeTimers()
  fireEvent.click(start)
  const extend = screen.getByRole('button', { name: '+1 min · Step 1 · Lemon cordial' })
  fireEvent.click(extend)
  fireEvent.click(extend)
  expect(schedule).toHaveBeenCalledExactlyOnceWith(10, 1, 1)
  await act(async () => resolveInitial('scheduled-alert'))
  expect(schedule).toHaveBeenCalledTimes(2)
  expect(schedule).toHaveBeenLastCalledWith(130, 1, 1, 'scheduled-alert')
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /Cancel timer · Step 1/ })))
  expect(cancel).toHaveBeenCalledExactlyOnceWith('scheduled-alert')
})

it.each([false, true])('keeps the server alert pending only for a hidden app (hidden: %s)', async (hidden) => {
  auth.notifications = true
  vi.stubGlobal('AudioContext', undefined)
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden)
  const schedule = vi.spyOn(push, 'scheduleRecipeTimerAlert').mockResolvedValue('scheduled-alert')
  const cancel = vi.spyOn(push, 'cancelRecipeTimerAlert').mockResolvedValue(undefined)
  openRecipe({ instruction: 'Simmer for 2 seconds.' })
  const time = await screen.findByRole('button', { name: /2 seconds.*start timer/i })
  vi.useFakeTimers()
  fireEvent.click(time)
  expect(schedule).toHaveBeenCalledWith(2, 1, 1)
  await act(() => vi.advanceTimersByTimeAsync(2200))
  expect(screen.getByRole('timer')).toHaveTextContent('Time’s up')
  expect(cancel).toHaveBeenCalledTimes(hidden ? 0 : 1)
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /Dismiss timer · Step 1/ })))
  expect(cancel).toHaveBeenCalledExactlyOnceWith('scheduled-alert')
})

it('puts cooking content first and reveals management options on demand', async () => {
  openRecipe({ cooking: true })
  expect(await screen.findByRole('heading', { name: 'Lemon cordial' })).toBeInTheDocument()
  const instructions = screen.getByText('Simmer until tender.')
  const options = screen.getByText('Recipe options')
  expect(instructions.compareDocumentPosition(options) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Planning tags' })).not.toBeVisible()
  expect(screen.getByRole('link', { name: 'Edit recipe' })).toHaveAttribute('href', '/recipes/1/edit')
  fireEvent.click(options)
  expect(await screen.findByRole('group', { name: 'Recipe types' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Planning tags' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Family rating' })).toBeInTheDocument()
  fireEvent.click(options)
  expect(screen.getByRole('heading', { name: 'Planning tags' })).not.toBeVisible()
  expect(screen.getByText('Simmer until tender.')).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Start cooking' }))
  expect(screen.getByRole('button', { name: 'Exit cooking mode' })).toBeInTheDocument()
})

it('adds and removes recipe types in Recipe options with one tap per change', async () => {
  const requests = openRecipe()
  fireEvent.click(await screen.findByText('Recipe options'))
  const choices = within(await screen.findByRole('group', { name: 'Recipe types' }))
  const drinks = choices.getByRole('button', { name: 'Beverages' })
  expect(drinks).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(drinks)
  await waitFor(() => expect(drinks).toHaveAttribute('aria-pressed', 'true'))
  expect(requests.mock.calls.find(([url]) => String(url).endsWith('/recipes/1/recipe-types'))?.[1]).toMatchObject({ method: 'PATCH', body: '{"recipe_types":["Dinner","Beverages"]}' })
  expect(within(screen.getByLabelText('Recipe types', { selector: '.tag-list' })).getByText('Beverages')).toBeVisible()
  const dinner = choices.getByRole('button', { name: 'Dinner' })
  fireEvent.click(dinner)
  await waitFor(() => expect(dinner).toHaveAttribute('aria-pressed', 'false'))
  expect(choices.getByRole('button', { name: 'Beverages' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Remove Lemon' })).toBeVisible()
})

it('shows a save error and keeps the last saved selection', async () => {
  openRecipe({ failSaving: true })
  fireEvent.click(await screen.findByText('Recipe options'))
  const bread = await screen.findByRole('button', { name: 'Bread' })
  fireEvent.click(bread)
  expect(await screen.findByRole('alert')).toHaveTextContent('Recipe types could not be saved')
  expect(bread).toHaveAttribute('aria-pressed', 'false')
  expect(bread).toBeEnabled()
})

it('saves the private opt-out and can share the recipe again', async () => {
  const requests = openRecipe()
  fireEvent.click(await screen.findByText('Recipe options'))
  const privacy = screen.getByRole('checkbox', { name: /Keep this recipe private/ })
  expect(privacy).not.toBeChecked()
  fireEvent.click(privacy)
  await waitFor(() => expect(privacy).toBeChecked())
  fireEvent.click(privacy)
  await waitFor(() => expect(privacy).not.toBeChecked())
  const writes = requests.mock.calls.filter(([path]) => String(path).endsWith('/visibility'))
  expect(writes.map(([, init]) => JSON.parse(String(init?.body)))).toEqual([{ is_public: false }, { is_public: true }])
  expect(screen.queryByText('Share recipe')).not.toBeInTheDocument()
})

it('keeps the recipe private if sharing fails', async () => {
  openRecipe({ privateRecipe: true, failSaving: true })
  fireEvent.click(await screen.findByText('Recipe options'))
  const privacy = screen.getByRole('checkbox', { name: /Keep this recipe private/ })
  expect(privacy).toBeChecked()
  fireEvent.click(privacy)
  expect(await screen.findByRole('alert')).toHaveTextContent('Recipe privacy could not be saved')
  expect(privacy).toBeChecked()
})

it.each([['viewer', true], ['editor', false]])('keeps type editing unavailable for a %s with ownership %s', async (role, own) => {
  auth.role = role
  const requests = openRecipe({ own })
  fireEvent.click(await screen.findByText('Recipe options'))
  expect(screen.queryByRole('group', { name: 'Recipe types' })).not.toBeInTheDocument()
  expect(screen.queryByRole('checkbox', { name: /Keep this recipe private/ })).not.toBeInTheDocument()
  expect(requests.mock.calls.some(([url]) => String(url).endsWith('/family/recipe-types'))).toBe(false)
})

it.each(['en', 'da', 'nl'] as const)('mentions quick recipe type editing in the %s guide', (locale) => {
  const tip = guideCopy[locale].steps.find((step) => step[2] === '/recipes')?.[1]
  expect(tip).toContain({ en: 'change recipe types from Recipe options', da: 'ændre opskriftstyper under Opskriftsindstillinger', nl: 'wijzigen via Receptopties' }[locale])
})

it.each(['en', 'da', 'nl'] as const)('explains both timer adjustment controls in the %s guide', (locale) => {
  const tip = guideCopy[locale].steps.find((step) => step[2] === '/recipes')?.[1]
  expect(tip).toContain({ en: 'Tap +1 min to add time or Edit', da: 'Tryk på +1 min for at tilføje tid eller Redigér', nl: 'Tik op +1 min om tijd toe te voegen of op Bewerken' }[locale])
})
