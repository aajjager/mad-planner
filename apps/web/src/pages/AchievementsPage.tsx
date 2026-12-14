import { useEffect, useState, type CSSProperties } from 'react'
import { getAchievements, getAchievementLeaderboard, type AchievementData, type AchievementProgress, type ActivityKind, type TrackLeaderboard, type TrackStanding, type LeaderboardKind } from '../api/achievements'
import { useAuth } from '../auth/AuthContext'
import { achievementCopy, achievementGroups, achievementLabel, type AchievementCopy } from '../components/achievementCopy'
import { AchievementIcon } from '../components/AchievementIcon'
import { AppIcon } from '../components/AppIcon'
import { localeTag } from '../i18n'
import { standingPlaces } from '../utils/achievementStandings'
import './AchievementsPage.css'

const kinds = ['added', 'imported', 'cooked'] as const
type Group = keyof typeof achievementGroups
type Track = { kind: LeaderboardKind; criterion: string }
type Format = (value: number) => string

function RankSteps({ rank }: { rank: number }) {
  return <div className="achievement-rank-steps" aria-hidden="true">{Array.from({ length: 10 }, (_, index) =>
    <i key={index} data-complete={index < rank} />)}</div>
}

function BadgeCard({ badge, t, format, onBoard }: { badge: AchievementProgress; t: AchievementCopy; format: Format; onBoard: () => void }) {
  const { kind, criterion, rank, count, next_target: target } = badge
  const label = achievementLabel(t, kind, criterion)
  const progress = target === null ? format(count) : t.progress.replace('{count}', format(count)).replace('{target}', format(target))
  return <article className="achievement-card" data-rank={rank} data-earned={rank > 0}>
    <div className="achievement-card__top">
      <AchievementIcon kind={kind} criterion={criterion} />
      <span className="achievement-level-pill">{t.rankLabel.replace('{rank}', format(rank))}</span>
    </div>
    <div className="achievement-card__body">
      <small>{t[kind]}</small>
      <h2>{label}</h2>
      <p className="achievement-rank">{rank ? t.ranks[rank - 1] : t.locked}</p>
      <RankSteps rank={rank} />
      {target !== null && <progress max={target} value={count} aria-label={label + ': ' + progress + ' ' + t.activity[kind]} />}
      <p>{progress} {t.activity[kind]}</p>
      <small>{target === null ? t.max : t.next.replace('{rank}', t.ranks[rank])}</small>
    </div>
    <button type="button" className="achievement-board-link" onClick={onBoard} aria-label={t.viewBoard + ': ' + t[kind] + ' · ' + label}>
      <AppIcon name="achievement" />{t.leaderboard}<span aria-hidden="true">›</span>
    </button>
  </article>
}

function StatsHero({ data, t, format, onBoard }: { data: AchievementData; t: AchievementCopy; format: Format; onBoard: (badge: AchievementProgress) => void }) {
  const earned = data.progress.filter(badge => badge.rank > 0).length
  const ranks = data.progress.reduce((sum, badge) => sum + badge.rank, 0)
  const next = data.progress.filter(badge => badge.next_target !== null)
    .sort((a, b) => b.count / b.next_target! - a.count / a.next_target!)[0]
  return <div className="achievement-hero">
    <div className="achievement-hero-main">
      <div className="achievement-ring" style={{ '--completion': (data.progress.length ? earned / data.progress.length * 100 : 0) + '%' } as CSSProperties}>
        <div><AppIcon name="achievement" /><strong>{format(earned)}</strong><small>/ {format(data.progress.length)}</small></div>
      </div>
      <div><p className="achievement-hero-label">{t.badges}</p><h2>{t.earned}</h2>
        <p><strong>{format(ranks)}</strong> {t.ranksEarned.toLocaleLowerCase()}</p></div>
    </div>
    {next && <button type="button" className="achievement-next" data-rank={next.rank + 1} onClick={() => onBoard(next)}>
      <AchievementIcon kind={next.kind} criterion={next.criterion} />
      <div><small>{t.nextGoal}</small><strong>{t[next.kind]} · {achievementLabel(t, next.kind, next.criterion)}</strong>
        <progress max={next.next_target!} value={next.count} aria-label={t.nextGoal} />
        <small>{t.progress.replace('{count}', format(next.count)).replace('{target}', format(next.next_target!))}</small></div>
      <span aria-hidden="true">›</span>
    </button>}
  </div>
}

function Leaderboard({ data, t, format, track, setTrack }: {
  data: AchievementData; t: AchievementCopy; format: Format; track: Track; setTrack: (track: Track) => void
}) {
  const { account } = useAuth()
  const [scope, setScope] = useState<'members' | 'families'>('members')
  const [result, setResult] = useState<{ key: string; board: TrackLeaderboard } | null>(null)
  const [failure, setFailure] = useState('')
  const [retry, setRetry] = useState(0)
  const key = track.kind + ':' + track.criterion
  useEffect(() => {
    const controller = new AbortController()
    void getAchievementLeaderboard(track.kind, track.criterion, controller.signal).then(board => {
      if (!controller.signal.aborted) setResult({ key, board })
    }).catch(() => { if (!controller.signal.aborted) setFailure(key) })
    return () => controller.abort()
  }, [track.kind, track.criterion, key, retry])

  const board = result?.key === key ? result.board : null
  const label = track.kind === 'all' ? t.overall : achievementLabel(t, track.kind, track.criterion)
  const options = data.progress.filter(badge => badge.kind === track.kind)
  const rows = standingPlaces(board?.[scope] ?? [])
  const active = rows.filter(row => row.place !== null)
  const podium = active.slice(0, 3)
  const mine = (row: TrackStanding) => row.id === (scope === 'members' ? account?.id : account?.family_id)

  function changeTrack(next: Track) { setFailure(''); setTrack(next) }
  function showRank(row: TrackStanding) {
    if (scope === 'members' && row.rank !== null) return row.rank ? t.ranks[row.rank - 1] : t.locked
    return ''
  }
  return <section className="achievement-board" aria-label={t.leaderboard}>
    <div className="achievement-board-filters">
      <div className="choice-chips achievement-activity-chips" role="group" aria-label={t.activityFilter}>
        {(['all', ...kinds] as const).map(kind => <button key={kind} className="choice-chip" type="button"
          aria-pressed={track.kind === kind} aria-label={kind === 'all' ? t.overall : t[kind]} onClick={() => changeTrack({ kind, criterion: 'all' })}>{t[kind]}</button>)}
      </div>
      {track.kind !== 'all' && <label className="achievement-track-select"><span>{t.tracks}</span>
        <select value={track.criterion} onChange={event => changeTrack({ ...track, criterion: event.target.value })}>
          {Object.entries(achievementGroups).map(([group, criteria]) => {
            const matching = options.filter(badge => (criteria as readonly string[]).includes(badge.criterion))
            return matching.length > 0 && <optgroup key={group} label={t[group as Group]}>{matching.map(badge =>
              <option key={badge.criterion} value={badge.criterion}>{achievementLabel(t, badge.kind, badge.criterion)}</option>)}</optgroup>
          })}
        </select>
      </label>}
      <div className="achievement-tabs achievement-board-scope" role="group" aria-label={t.leaderboard}>
        {(['members', 'families'] as const).map(item => <button key={item} type="button" aria-pressed={scope === item} onClick={() => setScope(item)}>{t[item]}</button>)}
      </div>
    </div>
    <div className="achievement-board-title">
      {track.kind === 'all' ? <span className="achievement-emblem"><AppIcon name="achievement" /></span> : <AchievementIcon kind={track.kind} criterion={track.criterion} />}
      <div><h2>{label}</h2><p>{track.kind === 'all' ? t.boardHelpOverall : t.boardHelpTrack}</p></div>
    </div>
    {failure === key && <div className="notice notice--error" role="alert">{t.invalid}{' '}<button type="button" className="text-button" onClick={() => { setFailure(''); setRetry(value => value + 1) }}>{t.retry}</button></div>}
    {!board && failure !== key && <p role="status">{t.loading}</p>}
    {board && <>
      {podium.length > 0 ? <div className="achievement-podium" aria-hidden="true">
        {podium.map(row => <div key={row.id} className="achievement-podium-card" data-place={row.place}>
          <span className="achievement-medal"><AppIcon name="achievement" /><b>{row.place}</b></span>
          <strong>{row.name}</strong><b>{format(row.count)}</b><small>{showRank(row) || t.countLabel}</small>
        </div>)}
      </div> : <p className="achievement-empty">{t.noActivity}</p>}
      <ol className="achievement-standing-list" aria-label={scope === 'members' ? t.members : t.families}>
        {rows.map(row => <li key={row.id} className="achievement-standing-row" data-mine={mine(row)}>
          <span className="achievement-position" data-place={row.place ?? 0} aria-label={row.place === null ? t.noRank : t.place + ' ' + format(row.place)}>{row.place === null ? '–' : format(row.place)}</span>
          <div className="achievement-standing-name">
            <strong>{row.name}{mine(row) && <small className="achievement-you">{scope === 'members' ? t.yourPlace : t.yourFamily}</small>}</strong>
            {scope === 'members' && <small>{row.family_names.join(' · ')}</small>}
            {showRank(row) && <small className="achievement-standing-rank" data-rank={row.rank}>{showRank(row)}</small>}
          </div>
          <div className="achievement-score"><strong>{format(row.count)}</strong><small>{t.countLabel}</small></div>
          {scope === 'families' && <details className="achievement-family-details">
            <summary>{t.members}</summary>
            <ul aria-label={t.members}>{track.kind === 'all'
              ? data.families.find(family => family.id === row.id)?.members.map(member => <li key={member.id}>
                <span>{member.name}</span>
                <dl className="achievement-breakdown">{kinds.map(kind => <div key={kind}><dt>{t[kind]}</dt><dd>{format(member[kind])}</dd></div>)}</dl>
              </li>)
              : board.families.find(family => family.id === row.id)?.members.map(member => <li key={member.id}>
                <span>{member.name}</span><strong>{format(member.count)}</strong>
              </li>)}</ul>
          </details>}
        </li>)}
      </ol>
      <p className="achievement-history">{t.history}</p>
    </>}
  </section>
}

export function AchievementsPage() {
  const locale = useAuth().account?.locale
  const t = achievementCopy(locale)
  const { format } = new Intl.NumberFormat(localeTag(locale))
  const [data, setData] = useState<AchievementData | null>(null)
  const [failure, setFailure] = useState(false)
  const [requestNumber, setRequestNumber] = useState(0)
  const [view, setView] = useState<'badges' | 'leaderboard'>('badges')
  const [kind, setKind] = useState<ActivityKind | 'all'>('all')
  const [group, setGroup] = useState<Group | 'all'>('all')
  const [track, setTrack] = useState<Track>({ kind: 'all', criterion: 'all' })

  useEffect(() => {
    const controller = new AbortController()
    void getAchievements(controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result)
    }).catch(() => {
      if (!controller.signal.aborted) setFailure(true)
    })
    return () => controller.abort()
  }, [requestNumber])

  function openBoard(badge: AchievementProgress) {
    setTrack({ kind: badge.kind, criterion: badge.criterion }); setView('leaderboard')
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  return <section className="page achievements-page">
    <div className="page-heading"><div><h1>{t.title}</h1></div></div>
    <div className="achievement-tabs" role="group" aria-label={t.title}>
      {(['badges', 'leaderboard'] as const).map(item => <button key={item} type="button" aria-pressed={view === item} onClick={() => setView(item)}>{t[item]}</button>)}
    </div>
    {failure && <div className="notice notice--error" role="alert">{t.invalid}{' '}
      <button className="text-button" type="button" onClick={() => { setFailure(false); setRequestNumber(requestNumber + 1) }}>{t.retry}</button>
    </div>}
    {!data && !failure && <p role="status">{t.loading}</p>}
    {data && view === 'badges' && <>
      <StatsHero data={data} t={t} format={format} onBoard={openBoard} />
      <div className="achievement-controls">
        <div className="choice-chips achievement-activity-chips" role="group" aria-label={t.badges}>
          {(['all', ...kinds] as const).map(item => <button key={item} type="button" className="choice-chip"
            aria-pressed={kind === item} onClick={() => { setKind(item); if (item === 'imported') setGroup('all') }}>{t[item]}</button>)}
        </div>
        {kind !== 'imported' && <div className="achievement-group-tabs" role="group" aria-label={t.tracks}>
          {(['all', ...Object.keys(achievementGroups)] as (Group | 'all')[]).map(item =>
            <button type="button" key={item} aria-pressed={group === item} onClick={() => setGroup(item)}>{t[item]}</button>)}
        </div>}
      </div>
      {Object.entries(achievementGroups).map(([groupName, criteria]) => {
        const badges = data.progress.filter(badge => (kind === 'all' || badge.kind === kind) && (criteria as readonly string[]).includes(badge.criterion))
        return badges.length > 0 && (group === 'all' || group === groupName) && <section className="achievement-section" key={groupName}>
          <div className="achievement-section-heading"><h2>{t[groupName as Group]}</h2><span>{format(badges.filter(badge => badge.rank > 0).length)} / {format(badges.length)}</span></div>
          <div className="achievement-grid">{badges.map(badge => <BadgeCard key={badge.kind + ':' + badge.criterion} badge={badge} t={t} format={format} onBoard={() => openBoard(badge)} />)}</div>
        </section>
      })}
    </>}
    {data && view === 'leaderboard' && <Leaderboard data={data} t={t} format={format} track={track} setTrack={setTrack} />}
  </section>
}
