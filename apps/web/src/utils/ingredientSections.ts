import type { RecipeIngredientInput } from '../api/recipes'

export function groupIngredientSections<T extends { section?: string | null }>(items: T[]) {
  const groups = new Map<string, { title: string; items: { item: T; index: number }[] }>()
  items.forEach((item, index) => {
    const title = item.section?.trim() ?? ''
    let group = groups.get(title)
    if (!group) {
      group = { title, items: [] }
      groups.set(title, group)
    }
    group.items.push({ item, index })
  })
  return [...groups.values()]
}

export function formatIngredientReview(ingredients: string[], sections: (string | null)[] = []): string {
  let last = ''
  const lines: string[] = []
  ingredients.forEach((ingredient, index) => {
    const section = sections[index]?.trim() ?? ''
    if (section !== last) {
      lines.push(section ? `## ${section}` : '##')
      last = section
    }
    lines.push(ingredient)
  })
  return lines.join('\n')
}

export function parseIngredientReview(text: string): RecipeIngredientInput[] {
  const ingredients: RecipeIngredientInput[] = []
  let section = ''
  for (const line of text.split('\n').map(value => value.trim()).filter(Boolean)) {
    if (line === '##' || line.startsWith('## ')) {
      section = line.slice(2).trim()
    } else {
      ingredients.push(section ? { raw_text: line, section } : { raw_text: line })
    }
  }
  return ingredients
}
