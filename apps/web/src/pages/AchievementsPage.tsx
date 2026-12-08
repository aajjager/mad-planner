import { useEffect, useState } from 'react'
import { getAchievements, type AchievementData, type AchievementProgress, type ActivityKind, type FamilyStanding, type MemberStanding } from '../api/achievements'
import { useAuth } from '../auth/AuthContext'
import { achievementCopy } from '../components/achievementCopy'
import { AchievementIcon } from '../components/AchievementIcon'
import { localeTag } from '../i18n'
import './AchievementsPage.css'

const kinds = ['added', 'imported', 'cooked'] as const
type Copy = ReturnType<typeof achievementCopy>

function BadgeCard({ badge, t, format }: { badge: AchievementProgress; t: Copy; format: (value: number) => string }) {
  const { kind, criterion, rank, count, next_target: target } = badge
  const label = criterion === 'all' ? t.titleAll[kind] : t.criteria[criterion as keyof Copy['criteria']] ?? criterion
  const progress = target === null ? format(count) : t.progress.replace('{count}', format(count)).replace('{target}', format(target))

  return <article className="achievement-card" data-earned={rank > 0}>
    <AchievementIcon kind={kind} criterion={criterion} />
    <div className="achievement-card__body">
      <small>{t[kind]}</small>
      <h2>{label}</h2>
      <p className="achievement-rank">{rank ? t.ranks[rank - 1] : t.locked}</p>
      {target !== null && <progress max={target} value={count} aria-label={`${label}: ${progress} ${t.activity[kind]}`} />}
      <p>{progress} {t.activity[kind]}</p>
      <small>{target === null ? t.max : t.next.replace('{rank}', t.ranks[rank])}</small>
    </div>
  </article>
}

function Totals({ standing, t, format }: { standing: MemberStanding; t: Copy; format: (value: number) => string }) {
  return <dl className="achievement-totals">{kinds.map(kind => <div key={kind}>
    <dt>{t[kind]}</dt><dd>{format(standing[kind])}</dd>
  </div>)}</dl>
}

function Leaderboard({ families, t, format }: { families: FamilyStanding[]; t: Copy; format: (value: number) => string }) {
  if (!families.length) return <p>{t.empty}</p>
  return <section className="achievement-board" aria-label={t.leaderboard}>
    <p>{t.boardHelp}</p>
    <ol>{families.map((family, index) => <li key={family.id}>
      <details>
        <summary><span className="achievement-place" aria-label={`${t.place} ${format(index + 1)}`}>{format(index + 1)}</span>
          <strong>{family.name}</strong><Totals standing={family} t={t} format={format} />
        </summary>
        <ul aria-label={t.members}>{family.members.map(member => <li key={member.id}>
          <span>{member.name}</span><Totals standing={member} t={t} format={format} />
        </li>)}</ul>
      </details>
    </li>)}</ol>
    <p className="muted">{t.history}</p>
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

  useEffect(() => {
    const controller = new AbortController()
    void getAchievements(controller.signal).then(result => {
      if (!controller.signal.aborted) setData(result)
    }).catch(() => {
      if (!controller.signal.aborted) setFailure(true)
    })
    return () => controller.abort()
  }, [requestNumber])

  const badges = data?.progress.filter(badge => kind === 'all' || badge.kind === kind)
  const earned = data?.progress.filter(badge => badge.rank > 0).length ?? 0

  return <section className="page achievements-page">
    <div className="page-heading"><div><h1>{t.title}</h1></div></div>
    <div className="achievement-tabs" role="group" aria-label={t.title}>
      {(['badges', 'leaderboard'] as const).map(item =>
        <button key={item} type="button" aria-pressed={view === item} onClick={() => setView(item)}>{t[item]}</button>
      )}
    </div>
    {failure && <div className="notice notice--error" role="alert">{t.invalid}{' '}
      <button className="text-button" type="button" onClick={() => { setFailure(false); setRequestNumber(requestNumber + 1) }}>{t.retry}</button>
    </div>}
    {!data && !failure && <p role="status">{t.loading}</p>}
    {data && view === 'badges' && <>
      <div className="achievement-controls">
        <p><strong>{format(earned)} / {format(data.progress.length)}</strong> {t.earned}</p>
        <div className="choice-chips" role="group" aria-label={t.badges}>
          {(['all', ...kinds] as const).map(item => <button key={item} type="button" className="choice-chip"
            aria-pressed={kind === item} onClick={() => setKind(item)}>{t[item]}</button>)}
        </div>
      </div>
      <div className="achievement-grid">{badges?.map(badge =>
        <BadgeCard key={`${badge.kind}:${badge.criterion}`} badge={badge} t={t} format={format} />)}
      </div>
    </>}
    {data && view === 'leaderboard' && <Leaderboard families={data.families} t={t} format={format} />}
  </section>
}
