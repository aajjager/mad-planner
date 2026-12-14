import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import type { AchievementProgress } from '../api/achievements'
import { achievementCelebrationEvent, mergeCelebrations, type AchievementCelebrationEvent } from '../utils/achievementCelebration'
import { achievementCopy, achievementLabel } from './achievementCopy'
import { AchievementIcon } from './AchievementIcon'
import { AppIcon } from './AppIcon'
import './AchievementCelebration.css'

const colors = ['#ffd36b', '#ff8e75', '#8be1bf', '#bca9ff', '#75cff1']

export function AchievementCelebration() {
  const { account } = useAuth()
  const t = achievementCopy(account?.locale)
  const [badges, setBadges] = useState<AchievementProgress[]>([])
  const seen = useRef(new Map<string, number>())
  const dialog = useRef<HTMLDialogElement>(null)
  const open = badges.length > 0

  useEffect(() => {
    function receive(event: Event) {
      const detail = (event as CustomEvent<AchievementCelebrationEvent>).detail
      if (!detail || detail.user_id !== account?.id || detail.family_id !== account?.family_id) return
      const fresh = detail.badges.filter(badge => {
        const key = badge.kind + ':' + badge.criterion
        if (badge.rank <= (seen.current.get(key) ?? 0)) return false
        seen.current.set(key, badge.rank)
        return true
      })
      if (fresh.length) setBadges(previous => mergeCelebrations(previous, fresh))
    }
    window.addEventListener(achievementCelebrationEvent, receive)
    return () => window.removeEventListener(achievementCelebrationEvent, receive)
  }, [account?.id, account?.family_id])

  useEffect(() => {
    const element = dialog.current
    if (!open || !element) return
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (typeof element.showModal === 'function') element.showModal()
    else element.setAttribute('open', '')
    element.querySelector<HTMLButtonElement>('.celebration-close')?.focus({ preventScroll: true })
    element.scrollTop = 0
    return () => {
      if (element.open) {
        if (typeof element.close === 'function') element.close()
        else element.removeAttribute('open')
      }
      if (previous?.isConnected) previous.focus()
    }
  }, [open])

  if (!open) return null
  const featured = badges.reduce((best, badge) => badge.rank > best.rank ? badge : best)
  const title = featured.rank > 1 ? t.levelUp : badges.length > 1 ? t.multiUnlock : t.newBadge
  return <dialog ref={dialog} className="achievement-celebration" aria-labelledby="achievement-celebration-title"
    onCancel={event => { event.preventDefault(); setBadges([]) }}>
    <div className="celebration-hero" data-rank={featured.rank}>
      <div className="celebration-confetti" aria-hidden="true">{Array.from({ length: 28 }, (_, index) => <i key={index}
        style={{ '--angle': (index * 137.5) % 360 + 'deg', '--distance': 68 + (index % 5) * 21 + 'px',
          '--confetti-color': colors[index % colors.length], '--delay': index % 5 * 35 + 'ms' } as CSSProperties} />)}</div>
      <button className="celebration-close" type="button" aria-label={t.close} onClick={() => setBadges([])}><AppIcon name="close" /></button>
      <div className="celebration-medallion"><AchievementIcon kind={featured.kind} criterion={featured.criterion} /></div>
      <p className="celebration-kicker">{t.rankLabel.replace('{rank}', String(featured.rank))}</p>
      <h2 id="achievement-celebration-title">{title}</h2>
      <p>{t.celebrationBody}</p>
    </div>
    <div className="celebration-body">
      <ul aria-label={t.badges}>{badges.map(badge => <li data-rank={badge.rank} key={badge.kind + ':' + badge.criterion}>
        <AchievementIcon kind={badge.kind} criterion={badge.criterion} />
        <div><small>{t[badge.kind]} · {badge.rank === 1 ? t.newLabel : t.upgradeLabel}</small>
          <strong>{achievementLabel(t, badge.kind, badge.criterion)}</strong><span>{t.ranks[badge.rank - 1]}</span></div>
        <span className="celebration-rank">{badge.rank}</span>
      </li>)}</ul>
      <button type="button" className="button button--primary celebration-continue" onClick={() => setBadges([])}>{t.keepGoing}</button>
      <Link className="celebration-link" to="/achievements" onClick={() => setBadges([])}>{t.viewAchievements} →</Link>
    </div>
  </dialog>
}
