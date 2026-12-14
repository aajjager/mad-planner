import { publishAchievementCelebration } from '../utils/achievementCelebration'

export type ActivityKind = 'added' | 'imported' | 'cooked'

export interface AchievementProgress {
  kind: ActivityKind
  criterion: string
  count: number
  rank: number
  next_target: number | null
}

export interface MemberStanding {
  id: number
  name: string
  added: number
  imported: number
  cooked: number
}

export interface FamilyStanding extends MemberStanding {
  members: MemberStanding[]
}

export interface AchievementData {
  progress: AchievementProgress[]
  families: FamilyStanding[]
}

export interface TrackStanding {
  id: number
  name: string
  count: number
  rank: number | null
  family_names: string[]
}
export interface TrackFamilyStanding extends TrackStanding {
  members: TrackStanding[]
}
export interface TrackLeaderboard {
  members: TrackStanding[]
  families: TrackFamilyStanding[]
}
export type LeaderboardKind = ActivityKind | 'all'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  if (!response.ok) throw new Error('Achievement request failed')
  const result = await response.json()
  if (init?.method === 'PUT') publishAchievementCelebration(response)
  return result
}

export const getAchievements = (signal?: AbortSignal) =>
  request<AchievementData>('/api/v1/achievements', { signal })

export const getCookingStatus = (id: number, signal?: AbortSignal) =>
  request<{ cooked: boolean }>(`/api/v1/recipes/${id}/cooked`, { signal })

export const markRecipeCooked = (id: number) =>
  request<{ cooked: boolean }>(`/api/v1/recipes/${id}/cooked`, { method: 'PUT' })

export const getAchievementLeaderboard = (kind: LeaderboardKind, criterion: string, signal?: AbortSignal) =>
  request<TrackLeaderboard>('/api/v1/achievements/leaderboard?' + new URLSearchParams({ kind, criterion }), { signal })
