export type OpenAIKeyStatus = {
  source: 'saved' | 'environment' | 'none' | 'unreadable'
  can_save: boolean
}

async function requestOpenAIKeyStatus(init?: RequestInit): Promise<OpenAIKeyStatus> {
  const response = await fetch('/api/v1/admin/openai', init)
  if (!response.ok) throw new Error('OpenAI settings request failed')
  return response.json()
}

export const getOpenAIKeyStatus = (signal: AbortSignal) => requestOpenAIKeyStatus({ signal })

export const saveOpenAIKey = (key: string) => requestOpenAIKeyStatus({
  method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key }),
})

export const removeOpenAIKey = () => requestOpenAIKeyStatus({ method: 'DELETE' })
