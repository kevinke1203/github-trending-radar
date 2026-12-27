import { shift } from "./dates.mjs"
import { picks } from "./picks.mjs"
import { guides } from "./guides.mjs"
import { boardsFor } from "./boards.mjs"

export function makeIssue(day, snapshots) {
  const dates = Array.from({length: 7}, (_, i) => shift(day, i - 6))
  const charts = dates.map(date => {
    const snapshot = snapshots.get(date)
    return snapshot && new Map(snapshot.projects.map(p => [p.repo.toLowerCase(), p]))
  })
  const snapshot = snapshots.get(day)
  const rows = snapshot.projects.map(p => {
    const key = p.repo.toLowerCase()
    // null is a missing observation, zero is absent from an observed chart.
    const ranks = charts.map(chart => chart ? (chart.get(key)?.rank ?? 0) : null)
    const appearances = ranks.filter(rank => rank > 0).length
    let streak = 1
    while (streak < 7 && ranks[6 - streak] > 0) streak++
    const state = ranks[5] === null ? "unknown" : ranks[5] ? "repeat" : appearances > 1 ? "back" : "new"
    const delta = ranks[5] ? ranks[5] - p.rank : null
    // Do not add overlapping daily gains. Compare actual endpoint totals.
    const first = charts[7 - streak]?.get(key)?.stars
    const net = streak > 1 && first != null && p.stars !== null ? p.stars - first : null
    return { ...p, date: day, ranks, appearances, streak, state, delta, net }
  })
  const leaders = rows.filter(p => p.gained !== null && p.gained > 0)
    .sort((a,b) => b.gained - a.gained || a.rank - b.rank).slice(0, 10)
  if (!leaders.length) throw new Error("No positive daily star counts for " + day)
  const rising = rows.filter(p => p.delta > 0).sort((a,b) => b.delta - a.delta)[0]
  const regulars = rows.filter(p => p.streak >= 2)
    .sort((a,b) => b.streak - a.streak || (b.net ?? -Infinity) - (a.net ?? -Infinity) || a.rank - b.rank)
  return {
    day, dates, rows, leaders, rising, regulars,
    capturedAt: snapshot.capturedAt,
    size: rows.length,
    observed: charts.filter(Boolean).length,
    newCount: charts[5] ? rows.filter(p => p.ranks[5] === 0).length : null,
    backCount: rows.filter(p => p.state === "back").length,
  }
}

export function decorate(issue, metadata) {
  const byKey = new Map(Object.entries(metadata).map(([k,v]) => [k.toLowerCase(), v]))
  for (const p of issue.rows) {
    const meta = byKey.get(p.repo.toLowerCase())
    const guide = guides[p.repo]
    p.created = meta?.created ?? null
    p.license = meta?.license ?? null
    p.archived = meta?.archived ?? false
    // Editorial copy takes precedence. A new repository can still be listed without it.
    const summary = meta?.description?.replace(/https?:\/\/\S+/gi,"").replace(/\s+/g," ").trim()
    p.guide = guide ?? {zh: summary, en: summary}
  }
  const pick = picks[issue.day]
  const selected = issue.leaders.find(p => p.repo === pick?.repo)
  issue.featured = (selected ?? issue.leaders.find(p => !p.archived && p.guide.zh) ?? issue.leaders[0]).repo
  if (selected) issue.note = pick
  issue.boards = boardsFor(issue)
  return issue
}
