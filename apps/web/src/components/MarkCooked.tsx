import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { getCookingStatus, markRecipeCooked } from '../api/achievements'
import { useAuth } from '../auth/AuthContext'
import { achievementCopy } from './achievementCopy'
import { AppIcon } from './AppIcon'

export function MarkCooked({ recipeId }: { recipeId: number }) {
  const t = achievementCopy(useAuth().account?.locale)
  const [cooked, setCooked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    void getCookingStatus(recipeId, controller.signal).then(result => {
      if (!controller.signal.aborted && result.cooked) setCooked(true)
    }).catch(() => { /* The write is still safe if the initial read fails. */ })
    return () => controller.abort()
  }, [recipeId])

  async function complete() {
    setBusy(true)
    setError(false)
    try { setCooked((await markRecipeCooked(recipeId)).cooked) }
    catch { setError(true) }
    finally { setBusy(false) }
  }

  return <>
    {cooked ? <Link className="button" to="/achievements" aria-live="polite">
      <AppIcon name="achievement" />{t.alreadyCooked}
    </Link> : <button className="button" type="button" disabled={busy} onClick={() => void complete()}>
      {busy ? t.saving : t.markCooked}
    </button>}
    {error && <span className="notice notice--error" role="alert">{t.cookingError}</span>}
  </>
}
