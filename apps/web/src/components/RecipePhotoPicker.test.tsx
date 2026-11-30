import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { RecipePhotoPicker } from './RecipePhotoPicker'
import { generateRecipePhotoVariants, recipePhotoOptions, RecipePhotoGenerationError } from '../api/recipePhotos'

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ account: { locale: 'en' } }) }))
vi.mock('../api/recipePhotos', async (importOriginal) => ({
  ...await importOriginal<typeof import('../api/recipePhotos')>(),
  generateRecipePhotoVariants: vi.fn(), recipePhotoOptions: vi.fn(),
}))
vi.mock('../utils/prepareRecipePhoto', () => ({ prepareRecipePhoto: async (file: File) => file }))

const file = (name: string) => new File(['photo'], name, { type: 'image/jpeg' })
const original = file('original.jpg')
const variants = Array.from({ length: 4 }, (_, index) => file(`variant-${index + 1}.jpg`))

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:photo'), revokeObjectURL: vi.fn() })
  vi.mocked(recipePhotoOptions).mockResolvedValue(true)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('offers separate camera and file inputs and uploads without sending the photo to ChatGPT', async () => {
  const choose = vi.fn()
  render(<RecipePhotoPicker onChoose={choose} />)
  const camera = screen.getByLabelText('Take photo')
  const upload = screen.getByLabelText('Upload photo')
  expect(camera).toHaveAttribute('capture', 'environment')
  expect(upload).not.toHaveAttribute('capture')
  fireEvent.change(upload, { target: { files: [original] } })
  fireEvent.click(await screen.findByRole('button', { name: 'Use photo' }))
  expect(choose).toHaveBeenCalledExactlyOnceWith(original)
  expect(generateRecipePhotoVariants).not.toHaveBeenCalled()
})

it('waits for consent after capture and saves only the selected variant', async () => {
  const choose = vi.fn()
  vi.mocked(generateRecipePhotoVariants).mockResolvedValue(variants)
  render(<RecipePhotoPicker onChoose={choose} />)
  fireEvent.change(screen.getByLabelText('Take photo'), { target: { files: [original] } })
  await screen.findByText(/your photo is sent to OpenAI only if/i)
  expect(generateRecipePhotoVariants).not.toHaveBeenCalled()
  expect(choose).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Generate four variants' }))
  await screen.findByRole('radio', { name: 'Variant 4' })
  expect(screen.getAllByRole('radio')).toHaveLength(5)
  expect(screen.getByRole('radio', { name: 'Original' })).toBeChecked()
  expect(choose).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('radio', { name: 'Variant 3' }))
  fireEvent.click(screen.getByRole('button', { name: 'Use photo' }))
  expect(choose).toHaveBeenCalledExactlyOnceWith(variants[2])
})

it('keeps the original available if generation fails', async () => {
  vi.mocked(generateRecipePhotoVariants).mockRejectedValue(Error('Provider error'))
  const choose = vi.fn()
  render(<RecipePhotoPicker onChoose={choose} />)
  fireEvent.change(screen.getByLabelText('Take photo'), { target: { files: [original] } })
  fireEvent.click(await screen.findByRole('button', { name: 'Generate four variants' }))
  await screen.findByRole('alert')
  fireEvent.click(screen.getByRole('button', { name: 'Use original' }))
  expect(choose).toHaveBeenCalledExactlyOnceWith(original)
})

it('explains a billing limit and keeps the original available', async () => {
  vi.mocked(generateRecipePhotoVariants).mockRejectedValue(new RecipePhotoGenerationError('billing_limit'))
  render(<RecipePhotoPicker onChoose={vi.fn()} />)
  fireEvent.change(screen.getByLabelText('Take photo'), { target: { files: [original] } })
  fireEvent.click(await screen.findByRole('button', { name: 'Generate four variants' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Check the project’s credits and limits')
  expect(screen.getByRole('button', { name: 'Use original' })).toBeEnabled()
})

it('ignores late generation output when the user keeps the original', async () => {
  let finish!: (result: File[]) => void
  vi.mocked(generateRecipePhotoVariants).mockImplementation(() => new Promise((resolve) => { finish = resolve }))
  const choose = vi.fn()
  render(<RecipePhotoPicker onChoose={choose} />)
  fireEvent.change(screen.getByLabelText('Take photo'), { target: { files: [original] } })
  fireEvent.click(await screen.findByRole('button', { name: 'Generate four variants' }))
  await waitFor(() => expect(generateRecipePhotoVariants).toHaveBeenCalledOnce())
  fireEvent.click(screen.getByRole('button', { name: 'Use original' }))
  await act(async () => finish(variants))
  expect(screen.queryByRole('radio')).not.toBeInTheDocument()
  expect(choose).toHaveBeenCalledExactlyOnceWith(original)
})
