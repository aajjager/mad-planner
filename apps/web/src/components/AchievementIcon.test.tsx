import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { AchievementIcon } from './AchievementIcon'
import { achievementCopy } from './achievementCopy'

afterEach(cleanup)

it('renders a distinct decorative design for every achievement', () => {
  const criteria = Object.keys(achievementCopy('en').criteria)
  const { container } = render(<>
    {(['added', 'imported', 'cooked'] as const).map(kind => <AchievementIcon key={kind} kind={kind} criterion="all" />)}
    {criteria.flatMap(criterion => (['added', 'cooked'] as const).map(kind =>
      <AchievementIcon key={`${criterion}:${kind}`} kind={kind} criterion={criterion} />))}
  </>)
  const icons = Array.from(container.children)
  expect(icons).toHaveLength(47)
  expect(new Set(icons.map(icon => icon.innerHTML)).size).toBe(47)
  expect(icons.every(icon => icon.getAttribute('aria-hidden') === 'true')).toBe(true)
})

it('keeps the subject when distinguishing a cooking badge from an adding badge', () => {
  const { container } = render(<>
    <AchievementIcon kind="added" criterion="rice" />
    <AchievementIcon kind="cooked" criterion="rice" />
  </>)
  const [added, cooked] = Array.from(container.children)
  expect(added.firstElementChild?.outerHTML).toBe(cooked.firstElementChild?.outerHTML)
  expect(added.lastElementChild?.outerHTML).not.toBe(cooked.lastElementChild?.outerHTML)
})
