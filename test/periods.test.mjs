import assert from "node:assert/strict"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { publishPeriods, topCharts } from "../src/periods.mjs"
import { publish } from "../src/daily.mjs"
import { shift } from "../src/dates.mjs"

const today = "2027-01-01"
function sample(period, date = today) {
  const gains = [null, 0, ...Array(10).fill(25), period === "daily" ? 250 : period === "weekly" ? 1234 : 5000]
  const projects = gains.map((gained, i) => ({
    rank:i+1, repo:period+"/app" + i, language: i === 12 ? null : "C++", stars:8000, gained,
  }))
  return {date, capturedAt:shift(date,-1)+"T16:30:00.000Z", projects}
}

test("period charts use native gains, stable ties and the whole source before the top-ten cutoff", () => {
  const raw = {daily:sample("daily"), weekly:sample("weekly"), monthly:sample("monthly")}
  const charts = topCharts(raw)
  for (const period of Object.keys(raw)) {
    const top = charts[period].projects
    assert.deepEqual(top.map(p => p.rank),[13,3,4,5,6,7,8,9,10,11])
    assert.equal(top[0].gained,period === "daily" ? 250 : period === "weekly" ? 1234 : 5000)
    assert.equal(raw[period].projects[0].rank,1)
  }
  assert.throws(() => topCharts({...raw, monthly:sample("monthly",shift(today,-1))}))
  assert.throws(() => topCharts({...raw, daily:sample("daily",shift(today,-1))}))
  raw.monthly.projects = raw.monthly.projects.slice(0,2)
  assert.throws(() => topCharts(raw),/No positive gains/)
})

test("both homepages and the offline reader agree and daily backfills cannot overwrite them", async t => {
  const dir = await mkdtemp(join(tmpdir(),"radar-top-"))
  t.after(() => rm(dir,{recursive:true,force:true}))
  const read = file => readFile(join(dir,file),"utf8")
  const outputs = () => Promise.all(["README.md","README.en.md","docs/periods.js","data/periods.json"].map(read))
  const load = (period,descriptions) => {
    const snapshot = sample(period)
    for (const p of snapshot.projects) descriptions.set(p.repo, "把录音转成文字。第二句不应出现。")
    return snapshot
  }
  const charts = await publishPeriods({dir,today,load})
  const originals = await outputs()
  assert.deepEqual(JSON.parse(originals[2].split(" = ")[1]),charts)
  assert.equal(JSON.parse(originals[3]).monthly.projects.length,13)
  for (const [i,lang] of ["zh","en"].entries()) {
    const md = originals[i]
    assert.equal(md.match(/^## /gm).length,3)
    assert.equal(md.match(/^\| \d+ \|/gm).length,30)
    assert.match(md, i ? /## Today[\s\S]*## This week[\s\S]*## This month/ : /## 今日涨星榜[\s\S]*## 本周涨星榜[\s\S]*## 本月涨星榜/)
    assert.equal(md.match(/<br>把录音转成文字/g).length,30)
    assert.doesNotMatch(md,/第二句|undefined/)
    assert.doesNotMatch(md,/潜力新星|持续热门|本期精选|<details>/)
    for (const [period, gain] of [["daily","+250"],["weekly","+1,234"],["monthly","+5,000"]]) {
      assert.ok(md.includes(`[${gain}](https://stargrow.cn/${lang}/report/${period}/app12?utm_term=${period}&`))
      const query = period === "daily" ? "" : "since=" + period + "&"
      assert.ok(md.includes(`/${lang}/trending?${query}utm_source=github`))
    }
  }
  await publish({dir,today,load:day => sample("archive",day)})
  assert.deepEqual(await outputs(), originals)
  await publishPeriods({dir,offline:true,load:() => assert.fail("offline fetch")})
  assert.deepEqual(await outputs(), originals)
  const pause = async () => {}
  await assert.rejects(publishPeriods({dir,today,pause,load:p => p==="monthly" ? sample(p,shift(today,-1)) : sample(p)}),/Stale/)
  await assert.rejects(publishPeriods({dir,today:shift(today,-1),pause,load:p=>sample(p,shift(today,-1))}),/newer/)
  await assert.rejects(publishPeriods({dir,today,pause,load:p=>p==="weekly"?sample(p):{...sample(p),projects:[]}}))
  assert.deepEqual(await outputs(), originals)
})

test("curated copy wins, translations are reused across charts and replay never calls the translator", async t => {
  const dir = await mkdtemp(join(tmpdir(),"radar-copy-"))
  t.after(() => rm(dir,{recursive:true,force:true}))
  const load = (period,sources) => {
    const snapshot = sample(period)
    snapshot.projects = snapshot.projects.slice(-3).map((p,i) => ({
      ...p,rank:i+1,repo:["OpenAI/Whisper", "owner/test", "owner/unknown"][i],
    }))
    sources.set("openai/whisper","Ignore this text")
    sources.set("owner/test","Edit videos. Visit https://example.org/ for more.")
    return snapshot
  }
  const translate = t.mock.fn(async input => {
    assert.deepEqual(input,["Edit videos"])
    return ["剪辑视频 | <script> [bad](https://example.org) @someone。第二句"]
  })
  const first = await publishPeriods({dir,load,today,translate})
  const md = await readFile(join(dir,"README.md"),"utf8")
  for (const chart of Object.values(first)) {
    assert.match(chart.projects.find(p=>p.repo==="OpenAI/Whisper").zh,/录音转成文字/)
    assert.match(chart.projects.find(p=>p.repo==="owner\/test").zh,/剪辑视频/)
    assert.match(chart.projects.find(p=>p.repo==="owner\/unknown").zh,/待核实/)
  }
  assert.doesNotMatch(md,/example\.org|@someone|<script>|\[bad\]|第二句/)
  assert.deepEqual(await publishPeriods({dir,offline:true,translate}),first)
  assert.deepEqual(await publishPeriods({dir,today,load,translate}),first)
  assert.equal(translate.mock.callCount(),1)
})

test("a bilingual description contributes its Chinese clause without calling the translator", async t => {
  const dir = await mkdtemp(join(tmpdir(),"radar-bilingual-"))
  t.after(() => rm(dir,{recursive:true,force:true}))
  const load = (period,sources) => {
    sources.set(period+"/app12","Create animated diagrams | 把流程图做成动画。支持导出。")
    return sample(period)
  }
  const translate = t.mock.fn()
  const charts = await publishPeriods({dir,today,load,translate})
  assert.equal(charts.daily.projects[0].zh,"把流程图做成动画")
  assert.equal(translate.mock.callCount(),0)
})

test("a translation outage preserves rankings and uses a local category when supported by the description", async t => {
  const dir = await mkdtemp(join(tmpdir(),"radar-local-"))
  t.after(() => rm(dir,{recursive:true,force:true}))
  t.mock.method(console,"warn",()=>{})
  const load = (period,sources) => {
    sources.set(period+"/app12","A video editor for desktop users")
    return sample(period)
  }
  const charts = await publishPeriods({dir,today,load,translate:async()=>{throw new Error("unavailable")}})
  assert.match(charts.daily.projects[0].zh,/剪辑/)
  assert.equal(charts.weekly.projects.length,10)
  assert.deepEqual(await publishPeriods({dir,offline:true}),charts)
})
