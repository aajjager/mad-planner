import { type FormEvent, useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { recipeRequestId } from '../utils/recipeRequestId'
import { listRecipeTypes, type RecipeType } from '../api/auth'
import { RecipePhotoPicker } from '../components/RecipePhotoPicker'
import { RecipeIngredientEditor } from '../components/RecipeIngredientEditor'
import { AppIcon } from '../components/AppIcon'
import { useAuth } from '../auth/AuthContext'
import { recipeTypeLabel, translator } from '../i18n'
import { createRecipe, replaceRecipe, uploadRecipeImage, type Recipe, type RecipeIngredientInput, type RecipeMealType, type RecipeWrite } from '../api/recipes'

const emptyIngredient = (): RecipeIngredientInput => ({ raw_text: '' })
const validAmount = (value: string) => /^(?:\d{1,8}(?:\.\d{1,4})?|\.\d{1,4})$/.test(value)
const mealTypes: RecipeMealType[] = ['breakfast', 'lunch', 'dinner']
export function CreateRecipePage({ initialRecipe }: { initialRecipe?: Recipe }) {
  const { account } = useAuth(); const t = translator(account?.locale)
  const steps = [t('details'), t('ingredients'), t('instructions'), t('review')]
  const navigate = useNavigate()
  const [ingredients, setIngredients] = useState<RecipeIngredientInput[]>(() =>
    initialRecipe?.ingredients.map(({ raw_text, section, ingredient_name, quantity, unit, quantity_max, preparation, notes }) => ({
      raw_text, ingredient_name: ingredient_name ?? undefined, quantity: quantity ?? undefined, unit: unit ?? undefined,
      quantity_max, preparation, notes, section,
    })) ?? [],
  )
  const [ingredientDraft, setIngredientDraft] = useState(emptyIngredient)
  const [editingIngredient, setEditingIngredient] = useState<number | null>(null)
  const ingredientInput = useRef<HTMLInputElement>(null)
  const [instructions, setInstructions] = useState(initialRecipe?.instructions.map((item) => item.text) || [''])
  const [selectedMealTypes, setSelectedMealTypes] = useState<RecipeMealType[]>(initialRecipe?.meal_types || ['dinner'])
  const [recipeTypes, setRecipeTypes] = useState<RecipeType[]>([])
  const [selectedRecipeTypes, setSelectedRecipeTypes] = useState<string[]>(initialRecipe?.recipe_types || [])
  const [step, setStep] = useState(0)
  const [recipeName, setRecipeName] = useState(initialRecipe?.name || '')
  const [photo, setPhoto] = useState<File | null>(null)
  const [photoPending, setPhotoPending] = useState(false)
  const [photoOpen, setPhotoOpen] = useState(false)
  const photoPanelId = useId()
  const requestId = useRef<string | null>(null)
  const savedRecipe = useRef(initialRecipe)
  const formRef = useRef<HTMLFormElement>(null)
  const [saving, setSaving] = useState(false); const [error, setError] = useState('')
  const toggleMealType = (mealType: RecipeMealType) => setSelectedMealTypes((current) => current.includes(mealType) ? current.filter((item) => item !== mealType) : [...current, mealType])
  useEffect(() => { listRecipeTypes().then((items) => { setRecipeTypes(items); const dinner = items.find((item) => item.meal_type === 'dinner'); if (dinner && !initialRecipe) setSelectedRecipeTypes([dinner.name]) }).catch((reason) => setError(reason.message)) }, [initialRecipe])
  const toggleRecipeType = (item: RecipeType) => setSelectedRecipeTypes((current) => current.includes(item.name) ? current.filter((name) => name !== item.name) : [...current, item.name])

  function resetIngredientDraft() {
    setIngredientDraft({ ...emptyIngredient(), section: ingredientDraft.section })
    setEditingIngredient(null)
    setError('')
  }

  function commitIngredientDraft(promptForName = false): number | undefined {
    const raw = ingredientDraft.raw_text.trim()
    const name = ingredientDraft.ingredient_name?.trim()
    const quantity = ingredientDraft.quantity?.trim().replace(',', '.') || undefined
    const maximum = ingredientDraft.quantity_max?.trim().replace(',', '.') || null
    const preparation = ingredientDraft.preparation?.trim() || null
    const notes = ingredientDraft.notes?.trim() || null
    const unit = ingredientDraft.unit && {
      ...ingredientDraft.unit, name: ingredientDraft.unit.name.trim(), symbol: ingredientDraft.unit.symbol.trim(),
    }

    if (!raw && !name) {
      if (!promptForName && editingIngredient === null && !quantity && !maximum && !preparation && !notes && !unit) return ingredients.length
      setError(t('ingredientNameRequired'))
      ingredientInput.current?.focus()
      return
    }
    if ((quantity && !validAmount(quantity)) || (maximum && !validAmount(maximum)) ||
        (quantity && maximum && Number(maximum) < Number(quantity))) {
      setError(t('ingredientInvalidAmount'))
      return
    }
    if (unit && (!unit.name || !unit.symbol)) {
      setError(t('ingredientCustomUnitRequired'))
      return
    }
    const amount = quantity && maximum ? `${quantity}–${maximum}` : quantity
    const text = [amount, unit?.symbol, name].filter(Boolean).join(' ')
    const item = {
      raw_text: raw || (preparation ? `${text}, ${preparation}` : text), ingredient_name: name || undefined,
      quantity, quantity_max: maximum, preparation, notes, unit, section: ingredientDraft.section?.trim() || undefined,
    }
    const next = editingIngredient === null ? [...ingredients, item] : ingredients.map((saved, index) => index === editingIngredient ? item : saved)
    setIngredients(next)
    resetIngredientDraft()
    return next.length
  }

  function editIngredient(index: number) {
    if (index === editingIngredient || commitIngredientDraft() === undefined) return
    setIngredientDraft(ingredients[index])
    setEditingIngredient(index)
    ingredientInput.current?.focus()
  }

  function continueToNextStep() {
    setError('')
    if (step === 0 && !recipeName.trim()) { (formRef.current?.elements.namedItem('name') as HTMLInputElement | null)?.reportValidity(); return }
    if (step === 0 && !initialRecipe && selectedRecipeTypes.length === 0) { setError(t('chooseRecipeTypeError')); return }
    if (step === 1) {
      const count = commitIngredientDraft()
      if (count === undefined) return
      if (!initialRecipe && count === 0) { setError(t('addIngredientError')); return }
    }
    if (step === 2 && !initialRecipe && !instructions.some((item) => item.trim())) { setError(t('addInstructionError')); return }
    setStep((current) => Math.min(current + 1, steps.length - 1))
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (photoPending || saving || step !== 3) return
    if (!initialRecipe && selectedRecipeTypes.length === 0) { setError(t('chooseRecipeTypeError')); return }
    const form = new FormData(event.currentTarget)
    const text = (name: string) => String(form.get(name) || '').trim() || undefined
    const minutes = (name: string) => { const value = String(form.get(name) || ''); return value ? Number(value) : undefined }
    const tags = String(form.get('tags') || '').split(',').map((tag) => tag.trim()).filter(Boolean)
    const payload: RecipeWrite = { name: String(form.get('name')).trim(), description: text('description'), source_url: text('source_url'), author: text('author'), servings: text('servings'), cuisine: text('cuisine'), category: text('category'), tags, meal_types: selectedMealTypes, recipe_types: selectedRecipeTypes, preparation_time_minutes: minutes('preparation'), cooking_time_minutes: minutes('cooking'), total_time_minutes: minutes('total'), ingredients, instructions: instructions.filter((step) => step.trim()).map((step) => ({ text: step.trim() })) }
    setSaving(true); setError('')
    try { const recipe = savedRecipe.current ? await replaceRecipe(savedRecipe.current.id, payload) : await createRecipe({ ...payload, request_id: requestId.current ??= recipeRequestId() }); savedRecipe.current = recipe; if (photo) await uploadRecipeImage(recipe.id, photo); navigate(`/recipes/${recipe.id}`) }
    catch (reason) { setError(reason instanceof Error ? reason.message : t('saveRecipeError')); setSaving(false) }
  }

  return <section className="page form-page">
    <Link className="back-link" to={initialRecipe ? `/recipes/${initialRecipe.id}` : "/recipes/add"}>← {t('cancel')}</Link>
    <div className={initialRecipe ? 'page-heading recipe-editor-heading' : 'page-heading'}>
      <div>
        <p className="eyebrow">{initialRecipe ? t('editRecipe') : t('manualRecipe')}</p>
        <h1>{initialRecipe ? t('editRecipe') : t('addRecipeTitle')}</h1>
        <p>{initialRecipe ? t('editRecipeIntro') : t('guidedRecipeIntro')}</p>
      </div>
      {initialRecipe && (
        <button
          className="recipe-editor-camera"
          type="button"
          aria-label={t(photo || initialRecipe.image_url ? 'replacePhoto' : 'addPhoto')}
          title={t(photo || initialRecipe.image_url ? 'replacePhoto' : 'addPhoto')}
          aria-expanded={photoOpen}
          aria-controls={photoPanelId}
          disabled={photoPending || saving}
          onClick={() => setPhotoOpen((open) => !open)}
        >
          <AppIcon name="camera" />
        </button>
      )}
    </div>
    {initialRecipe && (
      <div className="recipe-editor-photo" id={photoPanelId} hidden={!photoOpen}>
        {photoOpen && <RecipePhotoPicker onChoose={setPhoto} chosenPhoto={photo} onPendingChange={setPhotoPending} />}
      </div>
    )}
    <nav className="recipe-stepper" aria-label={initialRecipe ? t('editRecipe') : t('recipeCreationProgress')}>{steps.map((label, index) => <button type="button" disabled={index > step} className={index === step ? 'recipe-step recipe-step--current' : index < step ? 'recipe-step recipe-step--complete' : 'recipe-step'} onClick={() => index < step && setStep(index)} key={label}><span>{index + 1}</span>{label}</button>)}</nav>
    <form ref={formRef} onSubmit={submit}>
      <fieldset hidden={step !== 0}><legend>{t('recipeDetailsClassification')}</legend><div className="form-grid">
        <label className="field field--wide"><span>{t('name')} *</span><input name="name" required maxLength={300} value={recipeName} onChange={(event) => setRecipeName(event.target.value)} /></label>
        <label className="field field--wide"><span>{t('description')}</span><textarea name="description" defaultValue={initialRecipe?.description ?? undefined} rows={3} /></label>
        <label className="field"><span>{t('servings')}</span><input name="servings" defaultValue={initialRecipe?.servings ?? undefined} type="number" min="0.01" step="0.01" /></label><label className="field"><span>{t('cuisine')}</span><input name="cuisine" defaultValue={initialRecipe?.cuisine ?? undefined} /></label><label className="field"><span>{t('category')}</span><input name="category" defaultValue={initialRecipe?.category ?? undefined} placeholder={t('dinner')} /></label><label className="field"><span>{t('author')}</span><input name="author" defaultValue={initialRecipe?.author ?? undefined} /></label>
        <label className="field"><span>{t('preparationMinutes')}</span><input name="preparation" defaultValue={initialRecipe?.preparation_time_minutes ?? undefined} type="number" min="0" /></label><label className="field"><span>{t('cookingMinutes')}</span><input name="cooking" defaultValue={initialRecipe?.cooking_time_minutes ?? undefined} type="number" min="0" /></label><label className="field"><span>{t('totalMinutes')}</span><input name="total" defaultValue={initialRecipe?.total_time_minutes ?? undefined} type="number" min="0" /></label>
        <label className="field field--wide"><span>{t('tags')}</span><input name="tags" defaultValue={initialRecipe?.tags.join(", ")} placeholder={t('tagsPlaceholder')} /><small>{t('separateTags')}</small></label>
        <label className="field field--wide"><span>{t('sourceUrl')}</span><input name="source_url" defaultValue={initialRecipe?.source_url ?? undefined} type="url" /></label>
        {!initialRecipe && <div className="field field--wide"><span>{t('recipePhoto')}</span><RecipePhotoPicker onChoose={setPhoto} chosenPhoto={photo} onPendingChange={setPhotoPending} /></div>}
        <div className="field field--wide"><span>{t('recipeType')} *</span><div className="choice-chips">{recipeTypes.map((item) => <button type="button" aria-label={`${recipeTypeLabel(item.name, t)} ${t('recipeType')}`} className={`choice-chip${selectedRecipeTypes.includes(item.name) ? ' choice-chip--selected' : ''}`} aria-pressed={selectedRecipeTypes.includes(item.name)} onClick={() => toggleRecipeType(item)} key={item.id}>{recipeTypeLabel(item.name, t)}</button>)}</div><small>{t('recipeTypeHelp')}</small></div>
        <div className="field field--wide"><span>{t('suitableFor')}</span><div className="choice-chips">{mealTypes.map((mealType) => <button type="button" className={`choice-chip${selectedMealTypes.includes(mealType) ? ' choice-chip--selected' : ''}`} aria-pressed={selectedMealTypes.includes(mealType)} onClick={() => toggleMealType(mealType)} key={mealType}>{t(mealType)}</button>)}</div><small>{t('mealTypeHelp')}</small></div>
      </div></fieldset>
      <fieldset hidden={step !== 1}>
        <legend>{t('ingredients')}</legend>
        <RecipeIngredientEditor items={ingredients} draft={ingredientDraft} editing={editingIngredient}
          inputRef={ingredientInput} t={t} onChange={setIngredientDraft}
          onAdd={() => { if (commitIngredientDraft(true) !== undefined) ingredientInput.current?.focus() }}
          onEdit={editIngredient} onCancel={resetIngredientDraft}
          onRemove={() => {
            setIngredients((items) => items.filter((_, index) => index !== editingIngredient))
            resetIngredientDraft()
            ingredientInput.current?.focus()
          }}
        />
      </fieldset>
      <fieldset hidden={step !== 2}><div className="fieldset-heading"><legend>{t('instructions')}</legend><button className="text-button" type="button" onClick={() => setInstructions((steps) => [...steps, ''])}>+ {t('addStep')}</button></div><div className="repeat-list">{instructions.map((instruction, index) => <div className="instruction-row" key={index}><span>{index + 1}</span><textarea rows={2} value={instruction} onChange={(event) => setInstructions((currentInstructions) => currentInstructions.map((value, current) => current === index ? event.target.value : value))} placeholder={t('describeStep')} />{instructions.length > 1 && <button className="remove-button" type="button" onClick={() => setInstructions((currentInstructions) => currentInstructions.filter((_, current) => current !== index))}>{t('remove')}</button>}</div>)}</div></fieldset>
      <fieldset hidden={step !== 3}><legend>{t('reviewRecipe')}</legend><div className="recipe-review"><div><small>{t('recipe')}</small><strong>{recipeName}</strong></div><div><small>{t('types')}</small><strong>{selectedRecipeTypes.join(', ')}</strong></div><div><small>{t('suitableFor')}</small><strong>{selectedMealTypes.map((item) => t(item)).join(', ') || t('notSelected')}</strong></div><div><small>{t('photo')}</small><strong>{photo?.name || (initialRecipe?.image_url ? t('currentPhotoKept') : t('noPhoto'))}</strong></div><div><small>{t('ingredients')}</small><strong>{ingredients.length}</strong></div><div><small>{t('instructions')}</small><strong>{instructions.filter((item) => item.trim()).length}</strong></div></div><p className="muted">{t('reviewHelp')}</p></fieldset>
      {error && <p className="notice notice--error" role="alert">{error}</p>}<div className="form-actions">{step === 0 ? <Link className="button" to={initialRecipe ? `/recipes/${initialRecipe.id}` : "/recipes/add"}>{t('cancel')}</Link> : <button className="button" type="button" onClick={() => { setError(''); setStep((current) => current - 1) }}>{t('back')}</button>}{step < steps.length - 1 ? <button className="button button--primary" type="button" disabled={photoPending} onClick={continueToNextStep}>{t('continue')}</button> : <button className="button button--primary" disabled={saving || photoPending}>{saving ? t('saving') : t('saveRecipe')}</button>}</div>
    </form>
  </section>
}
