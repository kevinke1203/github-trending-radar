import assert from "node:assert/strict"
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { beijingDay, shift } from "../src/dates.mjs"
import { publish } from "../src/daily.mjs"
import { decorate, makeIssue } from "../src/issue.mjs"
import { digest } from "../src/render.mjs"

const day = "2026-03-09"
const prior = shift(day, -1)
function snapshot(date, rows) {
  return {
    date, capturedAt: date + "T13:50:01.000Z",
    projects: rows.map(([repo,gained], i) => ({repo, rank: i+1, gained, stars: 700, language: "C++"})),
  }
}

test("uses Beijing midnight across calendar boundaries", () => {
  assert.equal(beijingDay(Date.parse("2026-12-31T15:59:59.999Z")), "2026-12-31")
  assert.equal(beijingDay(Date.parse("2026-12-31T16:00:00Z")), "2027-01-01")
  assert.equal(shift("2024-03-01", -1), "2024-02-29")
})

test("ranks the full chart before taking ten, preserves ties and treats missing days separately", () => {
  const rows = Array.from({length: 12}, (_,i) => ["team/app" + i, 15])
  rows.push(["org/late", 50])
  const data = new Map([
    [shift(day,-7), snapshot(shift(day,-7), [["org/late",1]])],
    [shift(day,-3), snapshot(shift(day,-3), [["org/LATE",1]])],
    [prior, snapshot(prior, [["other/app",null], ["team/App0",0]])],
    [day, snapshot(day,rows)],
  ])
  const issue = makeIssue(day,data)
  assert.equal(issue.leaders.length,10)
  assert.deepEqual(issue.leaders.map(p=>p.rank),[13,1,2,3,4,5,6,7,8,9])
  assert.deepEqual(issue.leaders[0].ranks, [null,null,null,1,null,0,13])
  assert.equal(issue.leaders[0].appearances,2)
  assert.equal(issue.observed,3)
  assert.equal(issue.newCount,12)
  assert.equal(issue.rising.repo, "team/app0")
  data.delete(prior)
  assert.equal(makeIssue(day,data).newCount,null)
})

test("links go straight to the right repository and localized report", () => {
  const issue = makeIssue(day,new Map([[day, snapshot(day,[["owner/a",null],["owner/b",0],["owner/c",1]])]]))
  decorate(issue, {})
  assert.equal(issue.leaders.length,1)
  for (const en of [false,true]) {
    const md = digest(issue,{en})
    assert.match(md, /\[owner\/c\]\(https:\/\/github\.com\/owner\/c\)/)
    const links = [...md.matchAll(/\]\((https:\/\/stargrow\.cn[^)]+)\)/g)].map(m => new URL(m[1]))
    assert.equal(links.length,7)
    assert.equal(links.filter(u => u.pathname.endsWith("/report/owner/c")).length, 2)
    for (const {pathname,searchParams:q} of links) {
      assert.ok(pathname.startsWith(en ? "/en/" : "/zh/"))
      if (pathname.endsWith("rss.xml")) continue
      assert.equal(q.get("utm_source"),"github")
      assert.equal(q.get("utm_medium"),"referral")
      assert.equal(q.get("utm_campaign"),"github-trending-radar")
      if (pathname.includes("/report/")) {
        assert.ok(pathname.endsWith("/report/owner/c"))
        assert.equal(q.get("utm_content"), "report")
      } else assert.equal(q.get("utm_content"), pathname.includes("/trending") ? "board" : "tools")
    }
  }
})

test("each digest separates the publisher disclosure from rankings and links to the free review", () => {
  const issue = makeIssue(day,new Map([[day,snapshot(day,[["owner/a",35]])]]))
  decorate(issue, {})
  for (const options of [{}, {archived:true}, {en:true}]) {
    const md = digest(issue,options)
    const en = options.en
    const marker = en ? "Publisher disclosure" : "维护方说明"
    assert.equal(md.split(marker).length,2)
    const lastBoard = md.indexOf(en ? "## China open source picks" : "## 国产开源精选")
    assert.ok(lastBoard >= 0 && md.indexOf(marker) > lastBoard)
    assert.ok(md.includes(en ? "paid star service" : "按数量计费的涨星服务"))
    assert.ok(md.includes("github-acceptable-use-policies#4-spam-and-inauthentic-activity-on-github"))
    const [url] = md.match(/https:\/\/stargrow\.cn\/(?:zh|en)\/tools\/campaign-compare\?[^)]+/g) || []
    assert.equal(new URL(url).pathname, (en ? "/en" : "/zh") + "/tools/campaign-compare")
    assert.equal(new URL(url).searchParams.get("utm_term"), "growth-review")
  }
})

test("backfilling and replaying do not roll back the homepage or overwrite good data on failure", async t => {
  const dir = await mkdtemp(join(tmpdir(),"radar-test-"))
  t.after(() => rm(dir,{recursive:true,force:true}))
  const run = (args, load = async d => snapshot(d,[["team/radar",34]])) =>
    publish({dir,args,load,today:shift(day,1)})
  const read = file => readFile(join(dir,file),"utf8")
  async function files() {
    const result = {}
    for (const name of await readdir(dir,{recursive:true})) {
      if (/\.(md|json|svg|js|tmp)$/.test(name)) result[name] = await read(name)
    }
    return result
  }
  assert.equal((await run([])).day,day)
  assert.match(await read("archive/"+day+".md"), /1\/1/)
  await run([prior])
  assert.ok((await read("archive/latest.en.md")).startsWith("# Trending Radar · GitHub Daily · " + day))
  assert.match(await read("archive/"+day+".md"), /2\/2/)
  assert.match(await read("archive/"+day+".svg"), /<title id="title">GitHub Trending/)
  assert.ok((await read("archive/README.md")).indexOf(day) < (await read("archive/README.md")).indexOf(prior))
  const original = await files()
  await run([])
  await run(["--offline"], () => assert.fail("offline tried to fetch"))
  assert.deepEqual(await files(), original)
  await assert.rejects(run([], async () => { throw new Error("503") }),/503/)
  await assert.rejects(run([], async d => snapshot(d,[["org/none",null]])),/positive/)
  await assert.rejects(run([], async () => snapshot(prior,[["org/wrong",3]])))
  await assert.rejects(run([shift(day,1)]),/completed/)
  await assert.rejects(run(["../../somewhere"]))
  assert.deepEqual(await files(), original)
})
