import { useId } from 'react'
import type { translator } from '../i18n'
import { allergens, type Allergen } from '../utils/recipeAllergens'
import { AppIcon } from './AppIcon'
import './AllergenIcons.css'

type Translate = ReturnType<typeof translator>

export function AllergenBadges({ detected, t, compact = false }: { detected?: Allergen[]; t: Translate; compact?: boolean }) {
  if (!detected?.length) return null
  return <ul className={`allergen-badges${compact ? ' allergen-badges--compact' : ''}`} aria-label={t('allergenPossible')}>
    {detected.map((allergen) => <li key={allergen} title={compact ? t(`allergen_${allergen}`) : undefined}>
      <AppIcon name={`allergen_${allergen}`} />
      <span>{t(`allergen_${allergen}`)}</span>
    </li>)}
  </ul>
}

export function AllergenFilters({ excluded, onChange, t, disabled = false }: {
  excluded: Allergen[]
  onChange: (excluded: Allergen[]) => void
  t: Translate
  disabled?: boolean
}) {
  const helpId = useId()
  return <fieldset className="allergen-filters" aria-describedby={helpId} disabled={disabled}>
    <legend>{t('allergenFilter')}</legend>
    <p id={helpId}>{t('allergenFilterHelp')}</p>
    <div className="allergen-filters__choices">
      {allergens.map((allergen) => {
        const hidden = excluded.includes(allergen)
        return <button className="allergen-filters__choice" aria-pressed={hidden} type="button" key={allergen}
          onClick={() => onChange(hidden ? excluded.filter((item) => item !== allergen) : [...excluded, allergen])}>
          <span className="allergen-filters__icon"><AppIcon name={`allergen_${allergen}`} />
            {hidden && <span className="allergen-filters__cross"><AppIcon name="close" /></span>}
          </span>
          <span>{t(`allergen_${allergen}`)}</span>
        </button>
      })}
    </div>
  </fieldset>
}
