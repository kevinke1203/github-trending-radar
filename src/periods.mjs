import { mkdir, readFile, rename, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { setTimeout as wait } from "node:timers/promises"
import { beijingDay } from "./dates.mjs"
import { fetchPeriod, validateSnapshot } from "./source.mjs"
import { home } from "./render.mjs"
import { describeCharts } from "./briefs.mjs"

const root = fileURLToPath(new URL("../", import.meta.url))
const periods = ["daily", "weekly", "monthly"]

// GitHub supplies a separate gain for each period. Never sum daily snapshots.
export function topCharts(raw, day = raw.daily.date) {
  return Object.fromEntries(periods.map(period => {
    const snapshot = validateSnapshot(raw[period], day)
    const projects = snapshot.projects.filter(p => p.gained > 0)
      .sort((a, b) => b.gained - a.gained || a.rank - b.rank).slice(0, 10)
    if (!projects.length) throw new Error("No positive gains for " + period)
    return [period, {...snapshot, projects:projects.map(p=>({...p}))}]
  }))
}

async function refresh(period, load, pause, day, descriptions) {
  for (let attempt = 0; ; attempt++) {
    try {
      const board = await load(period, descriptions)
      if (board.date !== day) throw new Error("Stale chart for " + period)
      return board
    } catch (error) {
      if (attempt || /HTTP 4\d\d\b/.test(error.message)) throw error
      await pause(2000)
    }
  }
}

export async function publishPeriods({dir = root, offline = false, today = beijingDay(),
  load = fetchPeriod, pause = wait, translate} = {}) {
  const source = "data/periods.json"
  const previous = await readFile(join(dir, source), "utf8").then(JSON.parse).catch(err => {
    if (offline || err.code !== "ENOENT") throw err
  })
  const sources = periods.map(() => new Map())
  const raw = offline ? previous : Object.fromEntries(await Promise.all(periods.map(async (period, i) =>
    [period, await refresh(period, load, pause, today, sources[i])])))
  const charts = topCharts(raw, offline ? raw.daily.date : today)
  if (!offline && previous && periods.some(key => Date.parse(raw[key].capturedAt) < Date.parse(previous[key]?.capturedAt))) {
    throw new Error("Refusing to replace a newer chart")
  }
  const descriptions = new Map(sources.reverse().flatMap(source => [...source]))
  const notes = await describeCharts(charts,{descriptions,previous,offline,translate})
  if (!offline && Object.keys(notes).length) raw.notes = notes
  const files = new Map([
    ["README.md", home(charts)],
    ["README.en.md", home(charts, true)],
    ["docs/periods.js", "window.radarPeriods = " + JSON.stringify(charts).replaceAll("<", "\\u003c") + "\n"],
  ])
  if (!offline) files.set(source, JSON.stringify(raw, null, 2) + "\n")
  for (const folder of ["data", "docs"]) await mkdir(join(dir,folder), {recursive:true})
  for (const [name, content] of files) await writeFile(join(dir, name + ".tmp"), content, "utf8")
  for (const name of files.keys()) await rename(join(dir, name + ".tmp"), join(dir, name))
  return charts
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const charts = await publishPeriods({offline: process.argv.includes("--offline")})
  for (const period of periods) {
    const {date, projects} = charts[period]
    console.log(date, period, projects.length, projects[0].repo, "+" + projects[0].gained)
  }
}
