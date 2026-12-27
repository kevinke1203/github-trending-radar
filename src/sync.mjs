import { readdir } from "node:fs/promises"
import { join, resolve } from "node:path"
import { setTimeout as wait } from "node:timers/promises"
import { fileURLToPath } from "node:url"
import { publish } from "./daily.mjs"
import { assertDay, beijingDay, shift } from "./dates.mjs"
import { enrich } from "./metadata.mjs"
import { fetchSnapshot, validateSnapshot } from "./source.mjs"

const root = fileURLToPath(new URL("../", import.meta.url))

async function chartFor(day, load) {
  const board = validateSnapshot(await load(day), day)
  if (!board.projects.some(p => p.gained > 0)) throw new Error("No positive daily star counts for " + day)
  return board
}

// One attempt per missing date. Never fetch before the start of this archive.
export async function fetchMissing({ dir = root, target, load = fetchSnapshot }) {
  assertDay(target)
  const files = await readdir(join(dir, "data")).catch(err => {
    if (err.code !== "ENOENT") throw err
    return []
  })
  const dates = files.filter(name => /^\d{4}-\d\d-\d\d\.json$/.test(name)).map(name => name.slice(0,10)).sort()
  const backfill = []
  for (let i = 1; dates.length && i <= 6; i++) {
    const day = shift(target, -i)
    if (day <= dates[0]) break
    if (dates.includes(day)) continue
    try {
      backfill.push(await chartFor(day, load))
    } catch (err) {
      console.warn("Skipping unavailable chart for " + day)
      if (!/HTTP 404\b/.test(err?.message)) break
    }
  }
  return backfill.reverse()
}

export async function sync({ dir = root, today = beijingDay(), load = fetchSnapshot, save = publish,
  pause = wait, hydrate = load === fetchSnapshot ? enrich : null } = {}) {
  const target = shift(today, -1)
  // Yesterday is required. Check it before fetching optional history or writing anything.
  const latest = await chartFor(target, load).catch(async err => {
    if (!/HTTP (408|5\d\d)\b|fetch failed/i.test(err?.message) && err?.name !== "TimeoutError") throw err
    await pause(1500)
    return chartFor(target, load)
  })
  const backfill = await fetchMissing({dir, target, load})
  return save({dir, today, args: [target], load: async () => latest, hydrate, backfill})
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const issue = await sync()
  console.log(`Synced ${issue.day} · ${issue.size} repositories · ${issue.observed}/7 snapshots`,
    {gainers:issue.leaders.length, rising:issue.boards.rising.length,
      lasting:issue.boards.lasting.length, china:issue.boards.china.length})
}
