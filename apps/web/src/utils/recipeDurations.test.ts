import { expect, it } from 'vitest'
import { findRecipeDurations, formatRecipeCountdown, parseRecipeCountdown } from './recipeDurations'

it.each([
  ['Bake for 10 minutes at 180°C.', '10 minutes', 600],
  ['Lad det simre i 1½ time.', '1½ time', 5400],
  ['Roer 1 uur en 20 minuten.', '1 uur en 20 minuten', 4800],
  ['Lad det hvile i 1,5 timer.', '1,5 timer', 5400],
  ['Blend for 30 sec.', '30 sec', 30],
  ['Stir for 1 1/2 minutes.', '1 1/2 minutes', 90],
  ['Cook for 8–10 minutes.', '8–10 minutes', 480],
  ['Bake for 1 hr. 15 min.', '1 hr. 15 min', 4500],
  ['Warm it for 1/2 minute.', '1/2 minute', 30],
  ['Wacht 6 tot 8 minuten.', '6 tot 8 minuten', 360],
])('reads the recipe duration in %s', (text, duration, seconds) => {
  expect(findRecipeDurations(text)).toEqual([{ start: text.indexOf(duration), text: duration, seconds }])
})

it('keeps separate instructions and ignores temperatures, quantities and invalid durations', () => {
  const text = 'Set to 180 °C. Add 2 eggs. Simmer for 5 min, then blend for 45 seconds.'
  expect(findRecipeDurations(text).map((duration) => duration.text)).toEqual(['5 min', '45 seconds'])
  expect(findRecipeDurations('Wait 0 minutes or 1/0 hours.')).toEqual([])
  expect(findRecipeDurations('Add 2 eggs, 500 g flour and 180 ml milk.')).toEqual([])
  expect(formatRecipeCountdown(3601)).toBe('1:00:01')
  expect(formatRecipeCountdown(0)).toBe('0:00')
})

it.each([
  ['2', 120],
  ['1:05', 65],
  ['1:02:03', 3723],
  ['0:00', undefined],
  ['1:89', undefined],
  ['10081', undefined],
])('parses the edited countdown %s', (value, seconds) => {
  expect(parseRecipeCountdown(value)).toBe(seconds)
})
