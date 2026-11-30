export async function recipePhotoOptions(signal: AbortSignal): Promise<boolean> {
  const response = await fetch('/api/v1/recipe-photos/options', { signal })
  if (!response.ok) return false
  return (await response.json()).ai_available === true
}

export class RecipePhotoGenerationError extends Error {
  readonly reason: string

  constructor(reason: string) {
    super('Recipe photo generation failed')
    this.reason = reason
  }
}

export async function generateRecipePhotoVariants(photo: File, signal: AbortSignal): Promise<File[]> {
  const response = await fetch('/api/v1/recipe-photos/variants', {
    method: 'POST',
    headers: { 'Content-Type': photo.type },
    body: photo,
    signal,
  })
  if (!response.ok) throw new Error('Recipe photo generation failed')
  const { error, variants } = await response.json() as { error?: string; variants?: string[] }
  if (typeof error === 'string') throw new RecipePhotoGenerationError(error)
  if (!Array.isArray(variants) || variants.length !== 4) throw new Error('Expected four photo variants')
  return variants.map((encoded, index) => {
    if (typeof encoded !== 'string') throw new Error('Invalid photo variant')
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))
    return new File([bytes], `recipe-variant-${index + 1}.jpg`, { type: 'image/jpeg' })
  })
}
