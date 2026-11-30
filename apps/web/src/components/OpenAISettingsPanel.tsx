import { useEffect, useId, useState, type FormEvent } from 'react'
import { getOpenAIKeyStatus, removeOpenAIKey, saveOpenAIKey, type OpenAIKeyStatus } from '../api/instanceSettings'
import { useAuth } from '../auth/AuthContext'
import { translator } from '../i18n'

const sourceLabel = {
  none: 'openaiKeyMissing',
  saved: 'openaiKeyStored',
  environment: 'openaiKeyFromEnvironment',
  unreadable: 'openaiKeyUnreadable',
} as const

export function OpenAISettingsPanel() {
  const { account } = useAuth()
  const t = translator(account?.locale)
  const heading = useId()
  const [status, setStatus] = useState<OpenAIKeyStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    const request = new AbortController()
    void getOpenAIKeyStatus(request.signal).then(setStatus).catch(() => {
      if (!request.signal.aborted) setError('openaiKeyLoadFailed')
    })
    return () => request.abort()
  }, [])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const key = String(new FormData(form).get('key') ?? '').trim()
    if (!key || busy) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      setStatus(await saveOpenAIKey(key))
      form.reset()
      setMessage('openaiKeySaved')
    } catch {
      setError('openaiKeySaveFailed')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (busy || !window.confirm(t('openaiKeyRemoveConfirm'))) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      setStatus(await removeOpenAIKey())
      setMessage('openaiKeyRemoved')
    } catch {
      setError('openaiKeySaveFailed')
    } finally {
      setBusy(false)
    }
  }

  const canRemove = status?.source === 'saved' || status?.source === 'unreadable'
  return (
    <section className="family-panel" aria-labelledby={heading}>
      <h2 id={heading}>{t('openaiSettingsTitle')}</h2>
      <p>{t('openaiSettingsHelp')}</p>
      {status && <p>{t(sourceLabel[status.source])}</p>}
      {!status && !error && <p role="status">{t('openaiKeyLoading')}</p>}
      {status?.can_save === false && <p>{t('openaiKeyEncryptionMissing')}</p>}
      {status?.can_save && (
        <form onSubmit={(event) => void save(event)}>
          <label className="field">
            <span>{t('openaiKeyInput')}</span>
            <input name="key" type="password" autoComplete="off" autoCapitalize="none" spellCheck={false}
              maxLength={512} required disabled={busy} />
          </label>
          <div className="heading-actions">
            <button className="button button--primary" type="submit" disabled={busy}>{t('openaiKeySave')}</button>
          </div>
        </form>
      )}
      {canRemove && <button className="text-button" type="button" disabled={busy} onClick={() => void remove()}>{t('openaiKeyRemove')}</button>}
      {error === 'openaiKeyLoadFailed' && <p role="alert">{t('openaiKeyLoadFailed')}</p>}
      {error === 'openaiKeySaveFailed' && <p role="alert">{t('openaiKeySaveFailed')}</p>}
      {message === 'openaiKeySaved' && <p role="status">{t('openaiKeySaved')}</p>}
      {message === 'openaiKeyRemoved' && <p role="status">{t('openaiKeyRemoved')}</p>}
    </section>
  )
}
