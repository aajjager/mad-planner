import type { TrackStanding } from '../api/achievements'

export function standingPlaces(rows: TrackStanding[]) {
  let lastPlace = 0
  return rows.map((row, index) => {
    if (index === 0 || row.count !== rows[index - 1].count) lastPlace = index + 1
    return { ...row, place: row.count > 0 ? lastPlace : null }
  })
}
