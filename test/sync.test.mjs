import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { shift } from "../src/dates.mjs"
import { fetchMissing, sync } from "../src/sync.mjs"

const today = "2027-01-03"
const target = shift(today, -1)
const chart = (date, gained = 20) => ({
  date, capturedAt: date + "T14:00:00.000Z",
  projects: [{rank: 1, repo: "test/radar", language: "Go", stars: 300, gained}],
})

async function archive(t, offsets) {
  const dir = await mkdtemp(join(tmpdir(), "radar-sync-"))
  t.after(() => rm(dir, {recursive: true, force: true}))
  if (offsets.length) await mkdir(join(dir, "data"))
  for (const offset of offsets) {
    const day = shift(target, offset)
    await writeFile(join(dir, "data", day + ".json"), JSON.stringify(chart(day)))
  }
  return dir
}

test("sync checks yesterday once and hands validated gaps to a single publication", async t => {
  const dir = await archive(t, [-8, -5, -3])
  t.mock.method(console, "warn", () => {})
  const requested = []
  const save = t.mock.fn(async options => options)
  const options = await sync({dir, today, save, load: async day => {
    requested.push(day)
    if (day === shift(target,-2)) throw new Error("HTTP 404")
    return chart(day)
  }})
  assert.equal(save.mock.callCount(), 1)
  assert.deepEqual(options.args, ["2027-01-02"])
  assert.deepEqual(await options.load(target), chart(target))
  assert.deepEqual(requested, [0,-1,-2,-4,-6].map(i => shift(target,i)))
  assert.deepEqual(options.backfill, [-6,-4,-1].map(i => chart(shift(target,i))))
  assert.equal(options.hydrate, null)
})

test("no archive predating the first real local snapshot is inferred", async t => {
  for (const offsets of [[], [-1], [-2,-1], [-4,-3,-2,-1,0]]) {
    const dir = await archive(t, offsets)
    const load = t.mock.fn(day => chart(day))
    assert.deepEqual(await fetchMissing({dir,target,load}), [])
    assert.equal(load.mock.callCount(), 0)
  }
})

test("unavailable or malformed yesterday never triggers backfills or writes", async t => {
  const dir = await archive(t, [-7])
  for (const fail of [() => { throw new Error("HTTP 404") }, () => chart(today), day => chart(day, null)]) {
    const load = t.mock.fn(fail)
    const save = t.mock.fn()
    await assert.rejects(sync({dir, today, load, save}))
    assert.equal(save.mock.callCount(), 0)
    assert.equal(load.mock.callCount(), 1)
  }
})

test("retry a temporary upstream failure once and stop optional requests on rate limiting", async t => {
  const dir = await archive(t, [-7])
  t.mock.method(console, "warn", () => {})
  const pause = t.mock.fn()
  const requested = []
  const options = await sync({dir,today,pause,save:o => o,load:async day => {
    requested.push(day)
    if (requested.length === 1) throw new Error("HTTP 503")
    if (day === shift(target,-2)) throw new Error("HTTP 429")
    return chart(day)
  }})
  assert.deepEqual(requested,[target,target,shift(target,-1),shift(target,-2)])
  assert.equal(pause.mock.callCount(),1)
  assert.deepEqual(options.backfill,[chart(shift(target,-1))])
})
