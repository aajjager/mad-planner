import { useId, useRef, type RefObject } from 'react'
import type { RecipeIngredientInput, UnitInput } from '../api/recipes'
import type { translator } from '../i18n'
import { IngredientGroups } from './IngredientGroups'
import './RecipeIngredientEditor.css'

const units = [
  { name: 'gram', symbol: 'g', dimension: 'mass', label: 'ingredientGrams' },
  { name: 'kilogram', symbol: 'kg', dimension: 'mass', label: 'ingredientKilograms' },
  { name: 'milliliter', symbol: 'ml', dimension: 'volume', label: 'ingredientMillilitres' },
  { name: 'deciliter', symbol: 'dl', dimension: 'volume', label: 'ingredientDecilitres' },
  { name: 'liter', symbol: 'l', dimension: 'volume', label: 'ingredientLitres' },
  { name: 'teaspoon', symbol: 'tsk', dimension: 'volume', label: 'ingredientTeaspoons' },
  { name: 'tablespoon', symbol: 'spsk', dimension: 'volume', label: 'ingredientTablespoons' },
  { name: 'piece', symbol: 'stk', dimension: 'count', label: 'ingredientPieces' },
] as const

type Props = {
  items: RecipeIngredientInput[]
  draft: RecipeIngredientInput
  editing: number | null
  inputRef: RefObject<HTMLInputElement | null>
  t: ReturnType<typeof translator>
  onChange: (draft: RecipeIngredientInput) => void
  onAdd: () => void
  onEdit: (index: number) => void
  onRemove: () => void
  onCancel: () => void
}

export function RecipeIngredientEditor({ items, draft, editing, inputRef, t, onChange, onAdd, onEdit, onRemove, onCancel }: Props) {
  const details = useRef<HTMLDetailsElement>(null)
  const sectionListId = useId()
  const sections = [...new Set(items.flatMap(item => item.section ? [item.section] : []))]
  const custom = draft.unit && !units.some(({ name, symbol, dimension }) =>
    name === draft.unit?.name && symbol === draft.unit.symbol && dimension === draft.unit.dimension)
  const unitChoice = custom ? 'custom' : draft.unit?.name ?? ''
  function setMeasurement(change: Partial<RecipeIngredientInput>) {
    onChange({ ...draft, ...change, raw_text: draft.ingredient_name ? '' : draft.raw_text })
  }
  function changeUnit(value: string) {
    const choice = units.find(({ name }) => name === value)
    if (choice) {
      const { name, symbol, dimension } = choice
      setMeasurement({ unit: { name, symbol, dimension } })
    } else if (value === 'custom') {
      setMeasurement({ unit: { name: '', symbol: '', dimension: 'count' } })
      if (details.current) details.current.open = true
    } else {
      setMeasurement({ unit: undefined })
    }
  }
  function editUnit(unit: UnitInput, change: Partial<UnitInput>) {
    setMeasurement({ unit: { ...unit, ...change } })
  }

  return <div className="ingredient-editor">
    {items.length > 0 && <IngredientGroups items={items} className="ingredient-editor__list" otherLabel={t('ingredientSectionOther')} renderItem={(item, index) => <li key={index}>
        <span>{item.raw_text}</span>
        <button className="button ingredient-editor__edit" type="button"
          aria-label={`${t('editIngredient')} ${item.raw_text}`} onClick={() => onEdit(index)}>
          {t('editIngredient')}
        </button>
      </li>} />}
    <label className="field ingredient-section-field"><span>{t('ingredientSectionOptional')}</span>
      <input value={draft.section ?? ''} list={sectionListId} maxLength={120} placeholder={t('ingredientSectionExample')}
        onChange={event => onChange({ ...draft, section: event.target.value })} />
      <datalist id={sectionListId}>{sections.map(section => <option value={section} key={section} />)}</datalist>
    </label>
    <div className="ingredient-editor__fields">
      <label className="field ingredient-editor__name"><span>{t('ingredient')}</span>
        <input ref={inputRef} value={draft.ingredient_name ?? ''} maxLength={200} placeholder={t('ingredientNameExample')}
          onChange={(event) => onChange({ ...draft, ingredient_name: event.target.value, raw_text: '' })} />
      </label>
      <label className="field"><span>{t('ingredientAmount')}</span>
        <input inputMode="decimal" value={draft.quantity ?? ''} onChange={(event) => setMeasurement({ quantity: event.target.value })} />
      </label>
      <label className="field"><span>{t('unit')}</span>
        <select value={unitChoice} onChange={(event) => changeUnit(event.target.value)}>
          <option value="">{t('ingredientNoUnit')}</option>
          {units.map(({ name, label }) => <option value={name} key={name}>{t(label)}</option>)}
          <option value="custom">{custom && draft.unit?.name ? draft.unit.name : t('ingredientCustomUnit')}</option>
        </select>
      </label>
    </div>
    <details ref={details} className="ingredient-editor__details" key={editing ?? `new-${items.length}`}
      open={editing !== null && !draft.ingredient_name && !!draft.raw_text}>
      <summary>{t('ingredientMoreDetails')}</summary>
      <div className="ingredient-editor__fields">
        <label className="field"><span>{t('maximumQuantity')}</span>
          <input inputMode="decimal" value={draft.quantity_max ?? ''} onChange={(event) => setMeasurement({ quantity_max: event.target.value })} />
        </label>
        <label className="field"><span>{t('ingredientPreparation')}</span>
          <input value={draft.preparation ?? ''} maxLength={200} onChange={(event) => setMeasurement({ preparation: event.target.value })} />
        </label>
        <label className="field"><span>{t('ingredientNotes')}</span>
          <input value={draft.notes ?? ''} onChange={(event) => onChange({ ...draft, notes: event.target.value })} />
        </label>
        {custom && draft.unit && <div className="ingredient-editor__custom">
          <label className="field"><span>{t('ingredientCustomUnit')}</span><input value={draft.unit.name} maxLength={50}
            onChange={(event) => editUnit(draft.unit!, { name: event.target.value })} /></label>
          <label className="field"><span>{t('symbol')}</span><input value={draft.unit.symbol} maxLength={20}
            onChange={(event) => editUnit(draft.unit!, { symbol: event.target.value })} /></label>
          <label className="field"><span>{t('type')}</span><select value={draft.unit.dimension}
            onChange={(event) => editUnit(draft.unit!, { dimension: event.target.value as UnitInput['dimension'] })}>
            <option value="count">{t('count')}</option><option value="mass">{t('mass')}</option><option value="volume">{t('volume')}</option>
          </select></label>
        </div>}
        <label className="field ingredient-editor__original"><span>{t('originalText')}</span>
          <input value={draft.raw_text} onChange={(event) => onChange({ ...draft, raw_text: event.target.value })} />
        </label>
      </div>
    </details>
    <div className="ingredient-editor__actions">
      {editing !== null && <>
        <button className="button" type="button" onClick={onCancel}>{t('cancel')}</button>
        <button className="remove-button" type="button" onClick={onRemove}>{t('remove')}</button>
      </>}
      <button className="button button--primary" type="button" onClick={onAdd}>
        {editing === null ? `+ ${t('addIngredient')}` : t('saveIngredient')}
      </button>
    </div>
  </div>
}
