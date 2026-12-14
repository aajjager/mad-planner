import { useState } from 'react'
import { listRecipes, recoverIngredientSections, type Recipe } from '../api/recipes'
import { useAuth } from '../auth/AuthContext'
import { translator } from '../i18n'

export function RecoverIngredientSections({ recipe, onRecovered }: {
  recipe?: Recipe
  onRecovered?: () => void | Promise<void>
}) {
  const t = translator(useAuth().account?.locale)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState(false)

  async function recover() {
    setBusy(true)
    setMessage('')
    setError(false)
    try {
      const recipes = recipe ? [recipe] : await listRecipes()
      const eligible = recipes.filter(item => item.source_url && !item.ingredients.some(ingredient => ingredient.section))
      let updated = 0
      let failed = 0
      for (const [index, item] of eligible.entries()) {
        setMessage(t('ingredientSectionRecoverProgress').replace('{current}', String(index + 1)).replace('{total}', String(eligible.length)))
        try {
          if ((await recoverIngredientSections(item.id)).updated) updated += 1
        } catch { failed += 1 }
      }
      setMessage(t('ingredientSectionRecoverResult')
        .replace('{updated}', String(updated))
        .replace('{unchanged}', String(eligible.length - updated - failed))
        .replace('{failed}', String(failed)))
      if (updated) await onRecovered?.()
    } catch { setError(true) }
    finally { setBusy(false) }
  }

  return <div className="ingredient-section-recovery">
    {!recipe && <p className="muted">{t('ingredientSectionRecoverHelp')}</p>}
    <button className="button" type="button" disabled={busy} onClick={() => void recover()}>
      {t(recipe ? 'ingredientSectionRecoverOne' : 'ingredientSectionRecoverAll')}
    </button>
    {message && <p role="status">{message}</p>}
    {error && <p className="notice notice--error" role="alert">{t('ingredientSectionRecoverError')}</p>}
  </div>
}
