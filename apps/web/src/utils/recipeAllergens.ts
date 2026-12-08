export const allergens = [
  'gluten', 'milk', 'nuts', 'peanuts', 'eggs', 'soy', 'sesame',
  'fish', 'crustaceans', 'molluscs', 'celery', 'mustard', 'lupin', 'sulphites',
] as const

export type Allergen = typeof allergens[number]

export function hasExcludedAllergen(recipe: { detected_allergens?: Allergen[] }, excluded: Allergen[]) {
  return recipe.detected_allergens?.some((allergen) => excluded.includes(allergen)) ?? false
}
