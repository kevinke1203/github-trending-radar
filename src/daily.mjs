import { mkdir, readdir, readFile, writeFile, rename } from "node:fs/promises"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { assertDay, beijingDay, shift } from "./dates.mjs"
import { fetchSnapshot, validateSnapshot } from "./source.mjs"
import { makeIssue, decorate } from "./issue.mjs"
import { enrich, validateMetadata } from "./metadata.mjs"
import { chart } from "./chart.mjs"
import { digest, archive } from "./render.mjs"
import { boardSnapshot, collectPicks } from "./boards.mjs"
import { originFor } from "./origins.mjs"

const root = fileURLToPath(new URL("../", import.meta.url))

async function readData(dir) {
  const snapshots = new Map()
  const names = await readdir(dir).catch(err => {
    if (err.code !== "ENOENT") throw err
    return []
  })
  for (const file of names.filter(name => !["metadata.json", "periods.json"].includes(name) && name.endsWith(".json")).sort()) {
    const day = file.slice(0, -5)
    assertDay(day)
    const snapshot = JSON.parse(await readFile(join(dir, file), "utf8"))
    snapshots.set(day, validateSnapshot(snapshot, day))
  }
  return snapshots
}

export async function publish({ dir = root, args = [], load = fetchSnapshot, today = beijingDay(), backfill = [],
  hydrate = load === fetchSnapshot ? enrich : null } = {}) {
  const offline = args[0] === "--offline"
  if (args.length > 1 || args[0] === "") throw new Error("Usage: node src/daily.mjs [YYYY-MM-DD | --offline]")
  const target = !offline && (args[0] ?? shift(today, -1))
  if (target) {
    assertDay(target)
    if (target >= today) throw new Error("Choose a completed day in UTC+8")
  }
  const snapshots = await readData(join(dir, "data"))
  const files = new Map()
  if (target) {
    const snapshot = validateSnapshot(await load(target), target)
    for (const earlier of backfill) {
      const day = earlier.date
      validateSnapshot(earlier, day)
      if (day >= target || day < shift(target, -6) || snapshots.has(day)) throw new Error("Invalid backfill: " + day)
      snapshots.set(day, earlier)
      files.set(`data/${day}.json`, JSON.stringify(earlier, null, 2) + "\n")
    }
    snapshots.set(target, snapshot)
    files.set(`data/${target}.json`, JSON.stringify(snapshot, null, 2) + "\n")
  }
  // Rebuild derived files even on backfill. Metadata may complete notes for older dates.
  const days = [...snapshots.keys()].sort().reverse()
  if (!days.length) throw new Error("No snapshots to render")
  const issues = days.map(day => makeIssue(day, snapshots))
  const metaFile = "data/metadata.json"
  let metadata = validateMetadata(JSON.parse(await readFile(join(dir, metaFile), "utf8").catch(err => {
    if (err.code !== "ENOENT") throw err
    return "{}"
  })))
  if (target && hydrate) {
    const first = issues.find(i => i.day === target)
    const recent = [first, ...issues].flatMap(i => i.rows.map(p => p.repo))
    const repos = [...new Set([...recent.filter(repo => originFor(repo)), ...recent])]
    metadata = validateMetadata(await hydrate(repos, metadata))
    files.set(metaFile, JSON.stringify(metadata, null, 2) + "\n")
  }
  for (const issue of issues) decorate(issue, metadata)
  collectPicks(issues)
  for (const issue of issues) {
    files.set(`archive/${issue.day}.json`, boardSnapshot(issue))
    files.set(`archive/${issue.day}.svg`, chart(issue))
    files.set(`archive/${issue.day}.md`, digest(issue, { archived: true }))
  }
  files.set("archive/README.md", archive(issues))
  files.set("archive/latest.en.md", digest(issues[0], { en: true, archived: true }))
  const feed = issues.map(({regulars, rising, rows, ...issue}) => ({
    ...issue, rising, regular: regulars[0], sustained: regulars.filter(p => p.streak >= 3).length,
  }))
  files.set("docs/issues.js", "window.radarIssues = [\n" +
    feed.map(row => JSON.stringify(row).replaceAll("<", "\\u003c")).join(",\n") + "\n]\n")

  // Finish fetching, validating and rendering before changing the published issue.
  for (const folder of ["data", "archive", "docs"]) await mkdir(join(dir, folder), {recursive: true})
  for (const [name, content] of files) {
    const path = join(dir, name)
    await writeFile(path + ".tmp", content, "utf8")
    await rename(path + ".tmp", path)
  }
  return issues[0]
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const issue = await publish({args: process.argv.slice(2)})
  console.log(issue.day, "涨星", issue.leaders.length, "新星", issue.boards.rising.length,
    "持续热门", issue.boards.lasting.length, "国产精选", issue.boards.china.length)
}
