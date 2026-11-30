import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { generateRecipePhotoVariants, recipePhotoOptions, RecipePhotoGenerationError } from '../api/recipePhotos'
import { useAuth } from '../auth/AuthContext'
import { translator } from '../i18n'
import { prepareRecipePhoto } from '../utils/prepareRecipePhoto'
import './RecipePhotoPicker.css'

const generationMessages = new Map<string, Parameters<ReturnType<typeof translator>>[0]>([
  ['invalid_key', 'recipePhotoInvalidKey'],
  ['model_access', 'recipePhotoModelAccess'],
  ['billing_limit', 'recipePhotoBillingLimit'],
  ['rate_limit', 'recipePhotoRateLimit'],
  ['generation_timeout', 'recipePhotoTimeout'],
] as const)

function PhotoPreview({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    if (!image.current) return
    const objectUrl = URL.createObjectURL(file)
    image.current.src = objectUrl
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])
  return <img ref={image} alt="" />
}

type PhotoPickerProps = {
  onChoose: (file: File) => void | Promise<void>
  onPendingChange?: (pending: boolean) => void
  chosenPhoto?: File | null
}

export function RecipePhotoPicker({ onChoose, onPendingChange, chosenPhoto }: PhotoPickerProps) {
  const { account } = useAuth()
  const t = translator(account?.locale)
  const group = useId()
  const [aiAvailable, setAiAvailable] = useState(false)
  const [candidate, setCandidate] = useState<{ file: File; camera: boolean } | null>(null)
  const [variants, setVariants] = useState<File[]>([])
  const [selection, setSelection] = useState(0)
  const [phase, setPhase] = useState<'idle' | 'preparing' | 'generating' | 'saving'>('idle')
  const [error, setError] = useState('')
  const operation = useRef<AbortController | null>(null)
  const pending = candidate !== null || phase !== 'idle'

  useEffect(() => {
    const request = new AbortController()
    void recipePhotoOptions(request.signal).then(setAiAvailable).catch(() => {})
    return () => request.abort()
  }, [])
  useEffect(() => () => operation.current?.abort(), [])
  useEffect(() => onPendingChange?.(pending), [onPendingChange, pending])

  async function acquire(event: ChangeEvent<HTMLInputElement>, camera: boolean) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    operation.current?.abort()
    const request = new AbortController()
    operation.current = request
    setPhase('preparing')
    setError('')
    try {
      const prepared = await prepareRecipePhoto(file)
      if (request.signal.aborted) return
      setCandidate({ file: prepared, camera })
      setVariants([])
      setSelection(0)
    } catch {
      if (!request.signal.aborted) setError(t('recipePhotoInvalid'))
    } finally {
      if (!request.signal.aborted) setPhase('idle')
    }
  }

  async function generate() {
    if (!candidate || phase !== 'idle') return
    const request = new AbortController()
    operation.current = request
    setPhase('generating')
    setError('')
    try {
      const source = await prepareRecipePhoto(candidate.file, true)
      if (request.signal.aborted) return
      const photos = await generateRecipePhotoVariants(source, request.signal)
      if (request.signal.aborted) return
      setVariants(photos)
      setSelection(0)
    } catch (reason) {
      const message = reason instanceof RecipePhotoGenerationError ? generationMessages.get(reason.reason) : undefined
      if (!request.signal.aborted) setError(t(message ?? 'recipePhotoGenerationFailed'))
    } finally {
      if (!request.signal.aborted) setPhase('idle')
    }
  }

  async function choose(file: File) {
    operation.current?.abort()
    setPhase('saving')
    setError('')
    try {
      await onChoose(file)
      setCandidate(null)
      setVariants([])
    } catch {
      setError(t('recipePhotoSaveFailed'))
    } finally {
      setPhase('idle')
    }
  }

  function cancelSelection() {
    operation.current?.abort()
    setCandidate(null)
    setVariants([])
    setPhase('idle')
    setError('')
  }

  const disabled = phase === 'preparing' || phase === 'saving'
  return (
    <div className="recipe-photo-picker">
      <div className="recipe-photo-picker__actions">
        <label className="button recipe-photo-picker__input">
          {t('takeRecipePhoto')}
          <input type="file" accept="image/*" capture="environment" disabled={disabled} onChange={(event) => void acquire(event, true)} />
        </label>
        <label className="button recipe-photo-picker__input">
          {t('uploadRecipePhoto')}
          <input type="file" accept="image/*" disabled={disabled} onChange={(event) => void acquire(event, false)} />
        </label>
      </div>
      {phase === 'preparing' && <p role="status">{t('recipePhotoPreparing')}</p>}
      {phase === 'saving' && <p role="status">{t('uploading')}</p>}
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      {!candidate && chosenPhoto && <div className="recipe-photo-picker__preview"><PhotoPreview file={chosenPhoto} /></div>}
      {candidate && (
        <div className="recipe-photo-picker__review">
          {variants.length > 0 ? (
            <fieldset className="recipe-photo-picker__choices">
              <legend>{t('recipePhotoChoose')}</legend>
              <div className="recipe-photo-picker__grid">
                {[candidate.file, ...variants].map((file, index) => (
                  <label key={index} className="recipe-photo-picker__option">
                    <PhotoPreview file={file} />
                    <span>
                      <input type="radio" name={group} checked={selection === index} disabled={disabled} onChange={() => setSelection(index)} />
                      {index === 0 ? t('recipePhotoOriginal') : `${t('recipePhotoVariant')} ${index}`}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <>
              <div className="recipe-photo-picker__preview"><PhotoPreview file={candidate.file} /></div>
              {candidate.camera && <p>
                {phase === 'generating' ? <span role="status">{t('recipePhotoGenerating')}</span>
                  : aiAvailable ? t('recipePhotoAiConsent') : t('recipePhotoAiUnavailable')}
              </p>}
            </>
          )}
          <div className="recipe-photo-picker__actions">
            {candidate.camera && aiAvailable && variants.length === 0 && phase !== 'generating' &&
              <button type="button" className="button button--primary" disabled={disabled} onClick={() => void generate()}>{t('recipePhotoGenerate')}</button>}
            <button type="button" className="button" disabled={disabled} onClick={() => void choose(selection === 0 ? candidate.file : variants[selection - 1])}>
              {variants.length > 0 ? t('recipePhotoUseSelected') : candidate.camera ? t('recipePhotoUseOriginal') : t('recipePhotoUseSelected')}
            </button>
            <button type="button" className="text-button" disabled={disabled} onClick={cancelSelection}>{t('cancel')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
