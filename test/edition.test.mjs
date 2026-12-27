import assert from "node:assert/strict"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { publish } from "../src/daily.mjs"
import { shift } from "../src/dates.mjs"
import { decorate, makeIssue } from "../src/issue.mjs"
import { digest } from "../src/render.mjs"

const day = "2026-01-02"

function board(date, rows) {
  return {
    date, capturedAt: date + "T13:50:01.000Z",
    projects: rows.map(([repo, stars, gained = 50], i) => ({repo, stars, gained, rank: i+1, language: "Go"})),
  }
}

function edition(days, meta = {}) {
  const data = new Map(days.map((rows, i) => {
    const date = shift(day, i + 1 - days.length)
    return rows && [date, board(date, rows)]
  }).filter(Boolean))
  return decorate(makeIssue(day, data), meta)
}

test("tracks ranks across years, distinguishes returns, and uses totals at both streak endpoints", () => {
  const issue = edition([
    [["org/App", 20], ["dev/back", 3]],
    [["org/app", 100], ["dev/other", 1000]],
    [["dev/other", 1010], ["org/App", 80]],
    [["org/app", 102], ["dev/back", 20], ["dev/new", 900], ["dev/other", 999]],
  ])
  const [app, back, fresh, other] = issue.leaders
  assert.deepEqual(app.ranks, [null, null, null, 1, 1, 2, 1])
  assert.deepEqual([app.state, app.delta, app.streak, app.net], ["repeat", 1, 4, 82])
  assert.deepEqual([other.delta, other.streak, other.net], [-3, 3, -1])
  assert.deepEqual([back.state, back.appearances, back.streak, back.net], ["back", 2, 1, null])
  assert.deepEqual([fresh.state, fresh.delta], ["new", null])
  assert.deepEqual([issue.newCount, issue.backCount], [2, 1])
  assert.equal(issue.rising.repo, "org/app")
  assert.equal(issue.regulars[0].repo, "org/app")
  assert.match(digest(issue), /12-30 → 01-02.*\+82/)
})

test("missing days break streaks, missing star totals never turn into zero", () => {
  const past = [["org/app", 50]]
  const now = [["org/app", 67]]
  const gap = edition([past, null, now])
  assert.equal(gap.observed, 2)
  assert.equal(gap.newCount, null)
  assert.equal(gap.leaders[0].state, "unknown")
  assert.equal(gap.leaders[0].streak, 1)
  assert.equal(gap.regulars.length, 0)
  const missing = [["org/app", null]]
  for (const pair of [[past, missing], [missing, now]]) {
    const issue = edition([past, null, ...pair])
    assert.equal(issue.regulars[0].streak, 2)
    assert.equal(issue.regulars[0].net, null)
    assert.doesNotMatch(digest(issue), /净变化/)
  }
  assert.equal(edition([past, past]).regulars[0].net, 0)
  const week = edition([past, ...Array(6).fill(now), [["org/app", 70]]])
  assert.deepEqual([week.leaders[0].streak, week.leaders[0].net], [7, 3])
})

test("unreviewed entries receive no editorial endorsement or invented license", () => {
  const issue = edition([[["org/unknown", 12]]])
  const zh = digest(issue)
  const en = digest(issue, {en: true})
  assert.match(zh, /查看项目自述/)
  assert.match(zh, /许可未识别/)
  assert.doesNotMatch(zh, /本期精选|试一试|已归档/)
  assert.match(en, /Read the repository overview/)
  assert.match(en, /License unknown/)
  assert.doesNotMatch(en, /Editor's pick|Try this/)
})

test("compare links prefill the two relevant repositories in both languages only when both qualify", () => {
  const a = "alibaba/open-code-review"
  const b = "anthropics/claude-code-action"
  for (const en of [false, true]) {
    const md = digest(edition([[[b, 100], [a, 200]]]), {en})
    const matches = [...md.matchAll(/\]\((https:\/\/stargrow\.cn\/\w+\/tools\/compare\?[^)]+)\)/g)]
    assert.equal(matches.length, 1)
    const url = new URL(matches[0][1])
    assert.equal(url.pathname, en ? "/en/tools/compare" : "/zh/tools/compare")
    assert.equal(url.searchParams.get("a"), a)
    assert.equal(url.searchParams.get("b"), b)
    assert.equal(url.searchParams.get("utm_campaign"), "github-trending-radar")
    assert.equal(url.searchParams.get("utm_content"), "compare")
    assert.doesNotMatch(digest(edition([[[a, 100], [b, 100, 0]]]), {en}), /\/tools\/compare/)
  }
})

test("offline replay reuses metadata, escaping public descriptions in Markdown and the embedded feed", async t => {
  const dir = await mkdtemp(join(tmpdir(), "radar-edition-"))
  t.after(() => rm(dir, {recursive: true, force: true}))
  const read = name => readFile(join(dir, name), "utf8")
  const description = "Widget </script><b>test</b> | [click](https://example.invalid/) @team"
  const metadata = {"Org/App": {created: "2024-02-29", license: "MIT", archived: false, description}}
  const today = shift(day, 1)
  const load = async date => board(date, [["org/app", 120]])
  await publish({dir, today, load, hydrate: async (repos, cache) => {
    assert.ok(repos.includes("org/app"))
    assert.deepEqual(cache, {})
    return metadata
  }})
  assert.deepEqual(JSON.parse(await read("data/metadata.json")), metadata)
  const feed = await read("docs/issues.js")
  assert.doesNotMatch(feed, /</)
  const [entry] = JSON.parse(feed.replace(/^window\.radarIssues\s*=\s*/, "").trim().replace(/;$/, ""))
  assert.match(entry.leaders[0].guide.zh, /^Widget/)
  for (const path of ["README.md", "README.en.md", "archive/" + day + ".md"]) {
    const md = await read(path)
    assert.match(md, /Widget/)
    assert.match(md, /2024-02-29/)
    assert.doesNotMatch(md, /<\/script>|<b>test|example\.invalid|@team|\[click\]/)
    const row = md.split("\n").find(line => line.startsWith("| 1 |"))
    assert.equal(row.split("|").length, 7)
  }
  const offline = () => assert.fail("Offline publication attempted network access")
  const result = await publish({dir, today, args: ["--offline"], load: offline, hydrate: offline})
  assert.equal(result.leaders[0].license, "MIT")
  assert.equal(await read("docs/issues.js"), feed)
  await assert.rejects(publish({dir, today, load, hydrate: async () => ({"org/..": metadata["Org/App"]})}))
  assert.equal(await read("docs/issues.js"), feed)
  assert.deepEqual(JSON.parse(await read("data/metadata.json")), metadata)
})
