import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { OpenAISettingsPanel } from './OpenAISettingsPanel'

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ account: { locale: 'en' } }) }))

afterEach(() => { cleanup(); vi.restoreAllMocks() })

it('posts the key as a password field, clears it after saving, and removes it on confirmation', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_, init) => Response.json({
    source: init?.method === 'PUT' ? 'saved' : 'none', can_save: true,
  }))
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  render(<OpenAISettingsPanel />)
  const keyInput = await screen.findByLabelText('OpenAI API key')
  expect(keyInput).toHaveAttribute('type', 'password')
  expect(keyInput).toHaveValue('')
  fireEvent.change(keyInput, { target: { value: 'new-project-key' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save key' }))
  await screen.findByText('Key saved for this instance.')
  expect(fetch).toHaveBeenLastCalledWith('/api/v1/admin/openai', expect.objectContaining({
    method: 'PUT', body: '{"key":"new-project-key"}',
  }))
  expect(keyInput).toHaveValue('')
  expect(screen.queryByText('new-project-key')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Remove saved key' }))
  await screen.findByText('Saved OpenAI key removed.')
  expect(fetch).toHaveBeenLastCalledWith('/api/v1/admin/openai', { method: 'DELETE' })
})

it('explains why key storage is unavailable when the server encryption key is missing', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ source: 'none', can_save: false }))
  render(<OpenAISettingsPanel />)
  await screen.findByText('A valid server encryption key is required to save an API key.')
  expect(screen.queryByLabelText('OpenAI API key')).not.toBeInTheDocument()
})
