import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { RecoverIngredientSections } from './RecoverIngredientSections'
import { listRecipes, recoverIngredientSections } from '../api/recipes'

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ account: { locale: 'en' } }) }))
vi.mock('../api/recipes', () => ({
  listRecipes: vi.fn().mockResolvedValue([
    { id: 1, source_url: 'https://example.com/one', ingredients: [{ raw_text: 'flour' }] },
    { id: 2, source_url: 'https://example.com/two', ingredients: [{ raw_text: 'salt' }] },
    { id: 3, source_url: 'https://example.com/three', ingredients: [{ raw_text: 'sugar' }] },
    { id: 4, source_url: 'https://example.com/four', ingredients: [{ raw_text: 'milk', section: 'Filling' }] },
    { id: 5, source_url: null, ingredients: [{ raw_text: 'water' }] },
  ]),
  recoverIngredientSections: vi.fn()
    .mockResolvedValueOnce({ updated: true })
    .mockResolvedValueOnce({ updated: false })
    .mockRejectedValueOnce(new Error('Website unavailable')),
}))

afterEach(() => { cleanup(); vi.clearAllMocks() })

it('checks all eligible saved website recipes and reports mismatches and unavailable sources', async () => {
  render(<RecoverIngredientSections />)
  fireEvent.click(screen.getByRole('button', { name: 'Recover website ingredient sections' }))
  expect(await screen.findByText('1 updated · 1 already complete or unmatched · 1 unavailable')).toBeVisible()
  expect(listRecipes).toHaveBeenCalledTimes(1)
  expect(vi.mocked(recoverIngredientSections).mock.calls).toEqual([[1], [2], [3]])
})
