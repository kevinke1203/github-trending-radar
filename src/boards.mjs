import { originFor } from "./origins.mjs"
import { shift } from "./dates.mjs"

// Only include projects whose public team and license can both be checked.
// This is a conservative selection, not an exhaustive catalog of licenses.
const licenses = new Set([
  "0BSD","Apache-2.0","BSD-2-Clause","BSD-3-Clause","ISC","MIT","MIT-0","MPL-2.0",
  "MulanPSL-2.0","EPL-2.0","Unlicense","Zlib","BSL-1.0","Python-2.0","PostgreSQL",
  ...["GPL-2.0","GPL-3.0","LGPL-2.1","LGPL-3.0","AGPL-3.0"]
    .flatMap(id => [id, id+"-only", id+"-or-later"]),
])

export const boardNames = {
  rising: ["潜力新星榜","Rising stars"],
  lasting: ["持续热门榜","Staying power"],
  china: ["国产开源精选","China open source picks"],
}

export function boardsFor(issue) {
  const eligible = issue.rows.filter(p => !p.archived)
  const rising = eligible.filter(p => p.stars > 0 && p.stars < 10_000 && p.gained >= 30 &&
      p.gained <= p.stars && p.gained * 100 >= p.stars)
    .sort((a,b) => b.gained * a.stars - a.gained * b.stars || b.gained - a.gained || a.rank - b.rank)
    .slice(0,10).map(p => ({...p, share: (100 * p.gained / p.stars).toFixed(2) + "%"}))

  const lasting = issue.regulars.filter(p => !p.archived && p.streak >= 3).slice(0,10)
  const china = []
  for (const p of eligible) {
    const origin = originFor(p.repo)
    if (origin && licenses.has(p.license)) china.push({...p, origin})
  }
  china.sort((a,b) => (b.gained ?? -1) - (a.gained ?? -1) || a.rank - b.rank)
  return {rising, lasting, china:china.slice(0,10)}
}

// Keep the original observation date and metrics when carrying a pick forward.
// Never aggregate overlapping Star gains or let tomorrow leak into a backfill.
export function collectPicks(issues) {
  const byDay = new Map(issues.map(i => [i.day, i.boards.china]))
  for (const issue of issues) {
    const unique = new Map()
    for (let offset = 0; offset < 7 && unique.size < 10; offset++) {
      for (const p of byDay.get(shift(issue.day,-offset)) || []) {
        const key = p.repo.toLowerCase()
        if (!unique.has(key)) unique.set(key,p)
        if (unique.size === 10) break
      }
    }
    issue.boards.china = [...unique.values()]
  }
}

export function boardSnapshot({day, capturedAt, leaders, boards}) {
  const result = {day, capturedAt, boards:{}}
  for (const [id, rows] of Object.entries({gainers:leaders, ...boards})) {
    result.boards[id] = rows.map(({repo, date, rank, stars, gained, share, streak, net, origin, license}, i) =>
      ({position:i+1, repo, date, rank, stars, gained, share, streak, net, origin, license}))
  }
  return JSON.stringify(result,null,2) + "\n"
}
