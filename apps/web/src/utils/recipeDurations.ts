const fractions: Record<string, number> = {
  '¼': 1 / 4, '½': 1 / 2, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8,
}
const fraction = '[¼½¾⅓⅔⅛]'
const quantity = String.raw`(?:\d+\s+\d+/\d+|\d+/\d+|\d+\s*${fraction}|${fraction}|\d+(?:[.,]\d+)?)`
const range = String.raw`(?:\s*(?:[-–—]|\b(?:to|til|tot)\b)\s*${quantity})?`
const hour = 'hours?|hrs?|timer?|uren?|uur|u'
const minute = 'minutes?|minut(?:ter|en)?|mins?'
const second = 'seconds?|secs?|sek(?:und(?:er)?)?|seconden?|s'
const units = `${hour}|${minute}|${second}`
const boundary = String.raw`(?![\p{L}\p{N}])`
const part = String.raw`${quantity}${range}\s*(?:${units})${boundary}`
const durations = new RegExp(
  String.raw`(?<![\p{L}\p{N}/])(?<!\d[.,])${part}(?:\.?\s+(?:(?:and|og|en)\s+)?${part})*`,
  'giu',
)
const durationParts = new RegExp(String.raw`(${quantity})${range}\s*(${units})${boundary}`, 'giu')
const isHour = new RegExp(`^(?:${hour})$`, 'iu')
const isMinute = new RegExp(`^(?:${minute})$`, 'iu')
export const maxRecipeTimerSeconds = 7 * 24 * 3600

function readQuantity(value: string) {
  const lastCharacter = value.at(-1) ?? ''
  if (lastCharacter in fractions) {
    return Number(value.slice(0, -1).trim()) + fractions[lastCharacter]
  }
  if (value.includes('/')) {
    const [ratio, whole] = value.split(/\s+/).reverse()
    const [numerator, denominator] = ratio.split('/').map(Number)
    return Number(whole ?? 0) + numerator / denominator
  }
  return Number(value.replace(',', '.'))
}

export function findRecipeDurations(text: string) {
  return Array.from(text.matchAll(durations), (match) => {
    let seconds = 0
    for (const [, amount, measure] of match[0].matchAll(durationParts)) {
      seconds += readQuantity(amount) * (isHour.test(measure) ? 3600 : isMinute.test(measure) ? 60 : 1)
    }
    return { start: match.index, text: match[0], seconds: Math.round(seconds) }
  }).filter(({ seconds }) => Number.isSafeInteger(seconds) && seconds > 0 && seconds <= maxRecipeTimerSeconds)
}

export function parseRecipeCountdown(value: string): number | undefined {
  const text = value.trim()
  if (!/^\d+(?::[0-5]?\d){0,2}$/.test(text)) return
  const parts = text.split(':').map(Number)
  const seconds = parts.length === 1 ? parts[0] * 60 : parts.reduce((total, part) => total * 60 + part, 0)
  if (Number.isSafeInteger(seconds) && seconds >= 1 && seconds <= maxRecipeTimerSeconds) return seconds
}

export function formatRecipeCountdown(seconds: number) {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor(seconds / 60) % 60
  const remainder = String(seconds % 60).padStart(2, '0')
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${remainder}` : `${minutes}:${remainder}`
}
