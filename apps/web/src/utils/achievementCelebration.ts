import type { AchievementProgress } from '../api/achievements'

export type AchievementCelebrationEvent = { user_id: number; family_id: number; badges: AchievementProgress[] }
export const achievementCelebrationEvent = 'plainfood:achievement-celebration'

export function publishAchievementCelebration(response: Response) {
  if (!response.ok) return
  const value = response.headers?.get('X-Achievement-Celebration')
  if (!value) return
  try {
    const detail: AchievementCelebrationEvent = JSON.parse(value)
    if (Array.isArray(detail.badges) && detail.badges.length) {
      window.dispatchEvent(new CustomEvent(achievementCelebrationEvent, { detail }))
    }
  } catch {
    // A celebration is optional and never prevents a successfully saved recipe.
  }
}

export function mergeCelebrations(current: AchievementProgress[], incoming: AchievementProgress[]) {
  const byTrack = new Map(current.map(badge => [badge.kind + ':' + badge.criterion, badge]))
  for (const badge of incoming) {
    const key = badge.kind + ':' + badge.criterion
    if ((byTrack.get(key)?.rank ?? 0) < badge.rank) byTrack.set(key, badge)
  }
  return [...byTrack.values()]
}
