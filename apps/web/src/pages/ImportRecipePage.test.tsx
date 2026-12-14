import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { ImportRecipePage } from './ImportRecipePage'
import { createRecipe } from '../api/recipes'

const auth = vi.hoisted(() => ({ locale: 'en' }))
vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ account: { locale: auth.locale } }) }))
vi.mock('../api/auth', () => ({ listRecipeTypes: () => Promise.resolve([{ id: 1, name: 'Dinner', meal_type: 'dinner' }, { id: 2, name: 'Beverages', meal_type: null }]) }))
vi.mock('../api/recipes', () => ({
  previewRecipeImport: () => Promise.resolve({ name: 'Lemonade', ingredients: ['2 lemons'], ingredient_sections: ['Syrup'], instructions: ['Mix with water.'], suggested_recipe_types: [], warnings: [], source_url: 'https://example.com/lemonade', parser: 'jsonld' }),
  parseServingCount: () => undefined,
  createRecipe: vi.fn().mockResolvedValue({ id: 123 }),
}))
afterEach(() => { cleanup(); vi.clearAllMocks(); auth.locale = 'en' })

it.each([
  ['en', 'Recipe URL', 'Preview recipe', 'Beverages', 'Dinner', 'Save imported recipe'],
  ['da', 'Opskriftens URL', 'Forhåndsvis opskrift', 'Drikkevarer', 'Aftensmad', 'Gem importeret opskrift'],
  ['nl', 'Recept-URL', 'Recept bekijken', 'Dranken', 'Avondeten', 'Geïmporteerd recept opslaan'],
])('in %s lets a beverage be selected and saved without selecting a dinner type', async (locale, url, preview, beverageLabel, dinnerLabel, save) => {
  auth.locale = locale
  render(<MemoryRouter><ImportRecipePage /></MemoryRouter>)
  fireEvent.change(screen.getByRole('textbox', { name: url }), { target: { value: 'https://example.com/lemonade' } })
  fireEvent.click(screen.getByRole('button', { name: preview }))
  const beverage = await screen.findByRole('button', { name: beverageLabel })
  expect(screen.getByDisplayValue(/## Syrup\s+2 lemons/)).toBeVisible()
  fireEvent.click(beverage)
  expect(beverage).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: dinnerLabel })).toHaveAttribute('aria-pressed', 'false')
  fireEvent.click(screen.getByRole('button', { name: save }))
  await waitFor(() => expect(createRecipe).toHaveBeenCalledWith(expect.objectContaining({ name: 'Lemonade', recipe_types: ['Beverages'], meal_types: [], ingredients: [{ raw_text: '2 lemons', section: 'Syrup' }] })))
})
