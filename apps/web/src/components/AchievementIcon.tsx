import type { ActivityKind } from '../api/achievements'
import type { achievementCopy } from './achievementCopy'
import { AppIcon } from './AppIcon'
import './AchievementIcon.css'

type IconName = Parameters<typeof AppIcon>[0]['name']
type Criterion = keyof ReturnType<typeof achievementCopy>['criteria']

const criterionIcons = {
  dinner: 'dinner', breakfast: 'breakfast', lunch: 'lunch', dessert: 'dessert',
  beverages: 'beverages', bread: 'bread', soup: 'soup',
  asian: 'chopsticks', american: 'burger', spanish: 'paellaPan', italian: 'pizza',
  mexican: 'taco', nordic: 'snowflake', indian: 'mortar', mediterranean: 'oliveBranch', french: 'croissant',
  rice: 'rice', potatoes: 'potatoes', pasta: 'pasta', chicken: 'drumstick', fish: 'fish', beans: 'beans',
} satisfies Record<Criterion, IconName>

const overallIcons = {
  added: 'recipes', imported: 'importTray', cooked: 'cookingPot',
} satisfies Record<ActivityKind, IconName>

const actionIcons = {
  added: 'plus', imported: 'importTray', cooked: 'check',
} satisfies Record<ActivityKind, IconName>

export function AchievementIcon({ kind, criterion }: { kind: ActivityKind; criterion: string }) {
  const subject = Object.hasOwn(criterionIcons, criterion) ? criterionIcons[criterion as Criterion] : undefined
  return <span className="achievement-emblem" aria-hidden="true">
    <AppIcon name={subject ?? overallIcons[kind]} />
    {subject && <span className="achievement-emblem__action"><AppIcon name={actionIcons[kind]} /></span>}
  </span>
}
