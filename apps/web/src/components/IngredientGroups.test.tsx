import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { IngredientGroups } from './IngredientGroups'
import { formatIngredientReview, parseIngredientReview } from '../utils/ingredientSections'

afterEach(cleanup)

it('displays separate headings and retains repeated ingredient rows', () => {
  const ingredients = [
    { raw_text: '1 g salt', section: 'Bund' },
    { raw_text: '2 cups berries', section: 'Fyld' },
    { raw_text: '1 g salt', section: 'Bund' },
    { raw_text: '1 lemon' },
  ]
  render(<IngredientGroups items={ingredients} otherLabel="Other ingredients" renderItem={(item, index) => <li key={index}>{item.raw_text}</li>} />)
  const base = screen.getByRole('heading', { name: 'Bund' }).parentElement!
  const filling = screen.getByRole('heading', { name: 'Fyld' }).parentElement!
  expect(within(base).getAllByText('1 g salt')).toHaveLength(2)
  expect(within(filling).getByText('2 cups berries')).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Other ingredients' })).toBeVisible()
})

it('leaves ungrouped lists simple', () => {
  render(<IngredientGroups items={[{ raw_text: '1 egg', section: null }]} otherLabel="Other ingredients" renderItem={item => <li>{item.raw_text}</li>} />)
  expect(screen.queryByRole('heading')).not.toBeInTheDocument()
  expect(screen.getByRole('listitem')).toHaveTextContent('1 egg')
})

it('round trips imported sections and an ungrouped ingredient through the review', () => {
  const text = formatIngredientReview(['1 cup flour', '2 cups berries', '1 lemon'], ['Bund', 'Fyld', null])
  expect(text).toBe('## Bund\n1 cup flour\n## Fyld\n2 cups berries\n##\n1 lemon')
  expect(parseIngredientReview(text)).toEqual([
    { raw_text: '1 cup flour', section: 'Bund' },
    { raw_text: '2 cups berries', section: 'Fyld' },
    { raw_text: '1 lemon' },
  ])
})
