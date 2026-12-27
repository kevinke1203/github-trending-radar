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
  const gains = [null, 0, ...Array(10).fill(25), period === "weekly" ? 1234 : 5000]
  const projects = gains.map((gained, i) => ({
    rank:i+1, repo:period+"/app" + i, language: i === 12 ? null : "C++", stars:8000, gained,
  }))
  return {date, capturedAt:shift(date,-1)+"T16:30:00.000Z", projects}
}

test("period charts use native gains, stable ties and the whole source before the top-ten cutoff", () => {
  const raw = {weekly:sample("weekly"), monthly:sample("monthly")}
  const charts = topCharts(raw)
  for (const period of Object.keys(raw)) {
    const top = charts[period].projects
    assert.deepEqual(top.map(p => p.rank),[13,3,4,5,6,7,8,9,10,11])
    assert.equal(top[0].gained,period === "weekly" ? 1234 : 5000)
    assert.equal(raw[period].projects[0].rank,1)
  }
  assert.throws(() => topCharts({...raw, monthly:sample("monthly",shift(today,-1))}))
  raw.monthly.projects = raw.monthly.projects.slice(0,2)
  assert.throws(() => topCharts(raw),/No positive gains/)
})

test("both homepages and the offline reader agree and daily backfills cannot overwrite them", async t => {
  const dir = await mkdtemp(join(tmpdir(),"radar-top-"))
  t.after(() => rm(dir,{recursive:true,force:true}))
  const read = file => readFile(join(dir,file),"utf8")
  const outputs = () => Promise.all(["README.md","README.en.md","docs/periods.js","data/periods.json"].map(read))
  const load = period => sample(period)
  const charts = await publishPeriods({dir,today,load})
  const originals = await outputs()
  assert.deepEqual(JSON.parse(originals[2].split(" = ")[1]),charts)
  assert.equal(JSON.parse(originals[3]).monthly.projects.length,13)
  for (const [i,lang] of ["zh","en"].entries()) {
    const md = originals[i]
    assert.equal(md.match(/^## /gm).length,2)
    assert.equal(md.match(/^\| \d+ \|/gm).length,20)
    assert.match(md, i ? /## This week[\s\S]*## This month/ : /## 本周涨星榜[\s\S]*## 本月涨星榜/)
    assert.doesNotMatch(md,/潜力新星|持续热门|本期精选|<details>/)
    for (const [period, gain] of [["weekly","+1,234"],["monthly","+5,000"]]) {
      assert.ok(md.includes(`[${gain}](https://stargrow.cn/${lang}/report/${period}/app12?utm_term=${period}&`))
      assert.ok(md.includes(`/${lang}/trending?since=${period}&utm_source=github`))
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
