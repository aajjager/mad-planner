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

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  if (!response.ok) throw new Error('Achievement request failed')
  return response.json()
}

export const getAchievements = (signal?: AbortSignal) =>
  request<AchievementData>('/api/v1/achievements', { signal })

export const getCookingStatus = (id: number, signal?: AbortSignal) =>
  request<{ cooked: boolean }>(`/api/v1/recipes/${id}/cooked`, { signal })

export const markRecipeCooked = (id: number) =>
  request<{ cooked: boolean }>(`/api/v1/recipes/${id}/cooked`, { method: 'PUT' })
