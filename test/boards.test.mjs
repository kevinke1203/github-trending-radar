import assert from "node:assert/strict"
import test from "node:test"
import { mkdtemp, readFile, rm, mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { shift } from "../src/dates.mjs"
import { decorate, makeIssue } from "../src/issue.mjs"
import { collectPicks, boardSnapshot } from "../src/boards.mjs"
import { originFor } from "../src/origins.mjs"
import { digest } from "../src/render.mjs"
import { sync } from "../src/sync.mjs"

const end = "2026-12-26"
function snapshot(day, projects) {
  return {date:day,capturedAt:day+"T14:00:00Z",
    projects:projects.map(([repo,stars,gained],i)=>({rank:i+1,repo,language:"Go",stars,gained}))}
}
function make(days,metadata={}) {
  const snapshots = new Map()
  for (const [n,projects] of days) {
    const day = shift(end,n)
    snapshots.set(day,snapshot(day,projects))
  }
  const result=[...snapshots.keys()].sort().reverse().map(day=>decorate(makeIssue(day,snapshots),metadata))
  collectPicks(result)
  return result
}
const cn="deepseek-ai/3FS"
const meta={license:"MIT",archived:false,created:"2024-01-02",description:"File system"}

test("rising share uses the full chart, exact thresholds, then gain and original rank",()=>{
  const large = Array.from({length:10},(_,i)=>["org/big"+i,10_000,500])
  const [issue]=make([[0,[...large,["org/a",3000,30],["org/b",9000,90],["org/c",9000,90],
    ["org/d",150,29],["org/e",null,80],["org/f",3001,30],["org/g",30,31],
    ["org/h",100,50],["org/old",150,90]]]],{"org/old":{...meta,archived:true}})
  assert.ok(issue.leaders.every(p=>p.repo.startsWith("org/big")))
  assert.deepEqual(issue.boards.rising.map(p=>[p.repo,p.share]),[
    ["org/h","50.00%"],["org/b","1.00%"],["org/c","1.00%"],["org/a","1.00%"]])
  const md=digest(issue)
  assert.match(md,/潜力新星榜/)
  assert.match(md,/org\/h/)
  assert.match(md,/不足 3 天/)
  assert.match(digest(issue,{en:true}),/China open source picks/)
})

test("three consecutive days qualify, missing observations break the streak, totals beat added day gains",()=>{
  const chart=i=>[["a/steady",1000+20*i,10],["a/faster",1200+40*i,2],["a/unknown",i===-2?null:200,80]]
  const [current,prior]=make([-2,-1,0].map(i=>[i,chart(i)]))
  assert.deepEqual(current.boards.lasting.map(p=>[p.repo,p.streak,p.net]),[
    ["a/faster",3,80],["a/steady",3,40],["a/unknown",3,null]])
  assert.equal(prior.boards.lasting.length,0)
  assert.equal(make([-3,-1,0].map(i=>[i,chart(i)]))[0].boards.lasting.length,0)
})

test("verified project and license are both required, deduplicate by actual chart date and roll off on day eight",()=>{
  assert.equal(originFor("deepseek-ai/unrelated"),null)
  assert.deepEqual(originFor("DEEPSEEK-AI/3fs"),originFor(cn))
  const dates=[[-7,[[cn,900,90]]],[-6,[[cn,901,1]]],[-3,[[cn,930,29]]],[0,[["org/unknown",50,35]]]]
  for(const record of [{...meta,license:null},{...meta,archived:true},{...meta,license:"custom"}]){
    assert.equal(make(dates,{[cn]:record})[0].boards.china.length,0)
  }
  const issues=make(dates,{[cn]:meta})
  const [latest]=issues
  assert.deepEqual(latest.boards.china.map(p=>[p.date,p.gained]),[[shift(end,-3),29]])
  assert.equal(issues.at(-1).boards.china[0].date,shift(end,-7))
  assert.match(digest(latest),/deepseek-ai\/3FS\/blob\/main\/LICENSE/)
  assert.equal(make([dates[0],dates[3]],{[cn]:meta})[0].boards.china.length,0)
  assert.equal(make([dates[1],dates[3]],{[cn]:meta})[0].boards.china.length,1)
  const boards=JSON.parse(boardSnapshot(latest)).boards
  assert.deepEqual(Object.keys(boards),["gainers","rising","lasting","china"])
  assert.equal(boards.china[0].date,shift(end,-3))
})

test("sync publishes missing day and all boards to JSON, bilingual reports, archive and reader together",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"radar-boards-"))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const read=file=>readFile(join(dir,file),"utf8")
  await mkdir(join(dir,"data"))
  const load=day=>snapshot(day,[[cn,500,50]])
  const earliest=shift(end,-2)
  await writeFile(join(dir,"data",earliest+".json"),JSON.stringify(load(earliest)))
  await sync({dir,load,today:shift(end,1),hydrate:async()=>({[cn]:meta})})
  const json=JSON.parse(await read("archive/"+end+".json"))
  for(const rows of Object.values(json.boards))assert.equal(rows.length,1)
  assert.equal(json.boards.lasting[0].streak,3)
  assert.match(await read("archive/"+shift(end,-1)+".md"),/潜力新星榜/)
  assert.match(await read("archive/latest.en.md"),/Staying power/)
  assert.match(await read("archive/"+end+".md"),/国产开源精选/)
  const feed=JSON.parse((await read("docs/issues.js")).split(" = ")[1])
  assert.equal(feed.length,3)
  assert.equal(feed[0].boards.china[0].date,end)
  assert.equal(feed[0].boards.rising[0].share,"10.00%")
})
