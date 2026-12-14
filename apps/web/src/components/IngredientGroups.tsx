import { Fragment, type ReactNode } from 'react'
import { groupIngredientSections } from '../utils/ingredientSections'
import './IngredientGroups.css'

export function IngredientGroups<T extends { section?: string | null }>({ items, className, otherLabel, renderItem }: {
  items: T[]
  className?: string
  otherLabel: string
  renderItem: (item: T, index: number) => ReactNode
}) {
  const groups = groupIngredientSections(items)
  const hasSections = groups.some(group => group.title)
  return <>{groups.map(group => <div className={hasSections ? 'ingredient-group' : undefined} key={group.title}>
    {hasSections && <h3 className="ingredient-group__title">{group.title || otherLabel}</h3>}
    <ul className={className}>{group.items.map(({ item, index }) => <Fragment key={index}>{renderItem(item, index)}</Fragment>)}</ul>
  </div>)}</>
}
