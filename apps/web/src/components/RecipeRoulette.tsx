import { useContext, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import type { Recipe } from '../api/recipes'
import { useAuth } from '../auth/AuthContext'
import { localeTag, recipeTypeLabel, translator } from '../i18n'
import { RecipeActionsTargetContext } from '../utils/recipeActionsTarget'
import { AppIcon } from './AppIcon'
import { RecipeCardImage } from './RecipeCardImage'
import './RecipeRoulette.css'

const timeBands = [
  { label: 'rouletteShort', max: 30 },
  { label: 'rouletteMedium', max: 60 },
  { label: 'rouletteLong', max: Infinity },
] as const
const minimumRatings = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]

function totalMinutes(recipe: Recipe) {
  const { total_time_minutes: total, preparation_time_minutes: prep, cooking_time_minutes: cook } = recipe
  if (total != null) return total
  if (prep == null && cook == null) return null
  return (prep ?? 0) + (cook ?? 0)
}

export function RecipeRoulette({ recipes, recipeTypes, publicRecipes, rememberPosition }: {
  recipes: Recipe[]
  recipeTypes: string[]
  publicRecipes: boolean
  rememberPosition: () => void
}) {
  const locale = useAuth().account?.locale
  const t = translator(locale)
  const number = new Intl.NumberFormat(localeTag(locale))
  const triggerTarget = useContext(RecipeActionsTargetContext)
  const dialog = useRef<HTMLDialogElement>(null)
  const dialogId = useId()
  const titleId = useId()
  const [type, setType] = useState('')
  const [timeBand, setTimeBand] = useState('')
  const [minimumRating, setMinimumRating] = useState(0)
  const [pickedId, setPickedId] = useState<number | null | undefined>()
  const selectedType = recipeTypes.includes(type) ? type : ''
  const picked = recipes.find((recipe) => recipe.id === pickedId)
  const pickedTime = picked ? totalMinutes(picked) : null

  function spin() {
    const matches = recipes.filter((recipe) => {
      if (selectedType && !recipe.recipe_types?.includes(selectedType)) return false
      if (minimumRating > 0 && (recipe.family_rating ?? 0) < minimumRating) return false
      if (!timeBand) return true
      const minutes = totalMinutes(recipe)
      return minutes !== null && timeBands.find(({ max }) => minutes <= max)?.label === timeBand
    })
    const pool = matches.length > 1 ? matches.filter(({ id }) => id !== pickedId) : matches
    setPickedId(pool[Math.floor(Math.random() * pool.length)]?.id ?? null)
  }

  const trigger = <button className="header-icon-button recipe-roulette__trigger" type="button"
    aria-label={t('recipeRoulette')} title={t('recipeRoulette')} aria-haspopup="dialog" aria-controls={dialogId}
    onClick={() => dialog.current?.showModal()}>
    <AppIcon name="shuffle" />
  </button>

  return <>
    {triggerTarget ? createPortal(trigger, triggerTarget) : trigger}
    <dialog id={dialogId} className="recipe-roulette__dialog" ref={dialog} aria-labelledby={titleId}>
      <div className="recipe-roulette__heading">
        <h2 id={titleId}>{t('recipeRoulette')}</h2>
        <button type="button" className="recipe-roulette__close" aria-label={t('rouletteClose')} onClick={() => dialog.current?.close()}>
          <AppIcon name="close" />
        </button>
      </div>
      <form className="recipe-roulette__form" onSubmit={(event) => { event.preventDefault(); spin() }}>
        <label className="field"><span>{t('recipeTypeFilter')}</span>
          <select value={selectedType} onChange={(event) => { setType(event.target.value); setPickedId(undefined) }}>
            <option value="">{t('allRecipeTypes')}</option>
            {recipeTypes.map((name) => <option key={name} value={name}>{recipeTypeLabel(name, t)}</option>)}
          </select>
        </label>
        <label className="field"><span>{t('rouletteTime')}</span>
          <select value={timeBand} onChange={(event) => { setTimeBand(event.target.value); setPickedId(undefined) }}>
            <option value="">{t('rouletteAnyTime')}</option>
            {timeBands.map(({ label }) => <option key={label} value={label}>{t(label)}</option>)}
          </select>
        </label>
        <label className="field"><span>{t('rouletteMinRating')}</span>
          <select value={minimumRating} onChange={(event) => { setMinimumRating(Number(event.target.value)); setPickedId(undefined) }}>
            <option value={0}>{t('rouletteAnyRating')}</option>
            {minimumRatings.map((rating) => <option key={rating} value={rating}>{number.format(rating)} / 5</option>)}
          </select>
        </label>
        <button type="submit" className="button button--primary">
          <AppIcon name="shuffle" />{t(picked ? 'rouletteSpinAgain' : 'rouletteSpin')}
        </button>
      </form>
      <div role="status" className="recipe-roulette__result">
        {picked ? <div className="recipe-roulette__pick">
          <RecipeCardImage recipe={picked} />
          <div>
            <h3>{picked.name}</h3>
            {(pickedTime !== null || picked.family_rating != null) && <p>
              {pickedTime !== null && <span>{number.format(pickedTime)} min</span>}
              {picked.family_rating != null && <span>{number.format(picked.family_rating)} ★</span>}
            </p>}
          </div>
        </div> : pickedId !== undefined && <p>{t('rouletteNoMatches')}</p>}
      </div>
      {picked && <Link className="button recipe-roulette__open" to={`/recipes/${picked.id}`}
        state={publicRecipes ? { fromPublicRecipes: true } : undefined}
        onClick={() => { rememberPosition(); dialog.current?.close() }}>
        {t('rouletteOpen')}
      </Link>}
    </dialog>
  </>
}
