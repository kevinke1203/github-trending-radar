import assert from "node:assert/strict"
import test from "node:test"
import { enrich, validateMetadata } from "../src/metadata.mjs"

const record = { created: "2024-02-29", license: "MIT", archived: false, description: "Demo" }
const repo = "Owner/Repo"

function github(full_name, changes = {}, options = {}) {
  return Response.json({
    full_name, private: false, created_at: "2024-02-29T23:59:59Z", license: {spdx_id: "MIT"},
    archived: false, description: "Demo", ...changes,
  }, options)
}

test("only well-formed repository keys and narrow metadata fields enter the cache", () => {
  const data = { [repo]: record }
  assert.equal(validateMetadata(data), data)
  for (const input of [null, [], "invalid", { ...data, "owner/repo": record }, { "../x": record }])
    assert.throws(() => validateMetadata(input))
  for (const change of [
    { archived: "true" }, { created: "2025-02-29" }, { description: "x\n# caption" },
    { description: "\u202e" }, { license: "not a code" }, { more: true },
  ]) assert.throws(() => validateMetadata({[repo]: {...record, ...change}}))
})

test("cache hits skip network calls and fresh public metadata is limited to four fields", async () => {
  const previous = { [repo]: record }
  const calls = []
  const fetch = async (url, options) => {
    calls.push([url, options])
    return github("sample/first", {description: "  Demo\n", ignored: true})
  }
  const data = await enrich(["owner/repo", "Sample/first", "sample/FIRST"], previous, {fetch, token: "test"})
  assert.equal(calls.length, 1)
  const [[url, options]] = calls
  assert.equal(url, "https://api.github.com/repos/Sample/first")
  assert.equal(options.redirect, "error")
  assert.equal(options.headers.Authorization, "Bearer test")
  assert.ok(options.signal instanceof AbortSignal)
  assert.deepEqual(previous, {[repo]: record})
  assert.deepEqual(data, {...previous, "Sample/first": record})
})

test("anonymous reads skip bad paths, mismatched or non-public repositories and malformed results", async () => {
  const calls = []
  const fetch = async (url, options) => {
    assert.ok(!("Authorization" in options.headers))
    const name = url.split("/").pop()
    calls.push(name)
    if (name === "missing") return new Response("", {status: 404})
    if (name === "renamed") return github("other/renamed")
    if (name === "secret") return github("dev/secret", {private:true})
    if (name === "bad") return github("dev/bad", {created_at: "2024-02-31T23:59:59Z"})
    return github("dev/old", {description: null, archived: true, license: {spdx_id: "NOASSERTION"}})
  }
  const data = await enrich([
    "../secret", "dev/..", "dev/test.git", "dev/x?foo", "/dev/x", "dev/a#b", "b--d/test",
    "dev/missing", "dev/renamed", "dev/secret", "dev/bad", "dev/old",
  ], {}, {fetch, token: ""})
  assert.deepEqual(calls, ["missing", "renamed", "secret", "bad", "old"])
  assert.deepEqual(data, {"dev/old": {...record, description: null, archived: true, license: null}})
})

test("network failure leaves previous entries intact and a rate limit stops further calls", async t => {
  const warn = t.mock.method(console, "warn", () => {})
  let count = 0
  const data = await enrich(["a/b", "c/d", "e/f", "g/h"], {[repo]: record}, {
    token: "test",
    fetch: async () => {
      count++
      if (count === 1) throw new Error("network failure with a token")
      if (count === 2) return github("c/d")
      return new Response(null, {status: 429})
    },
  })
  assert.equal(count, 3)
  assert.deepEqual(data, {[repo]: record, "c/d": record})
  assert.equal(warn.mock.callCount(),1)
  assert.doesNotMatch(warn.mock.calls[0].arguments.join(" "), /token/)
})

test("requests stop at the daily cap or on the last remaining GitHub call", async () => {
  const repos = Array.from({length:14}, (_,i) => "org/r" + i)
  for (const limit of [4,10]) {
    let count = 0
    const fetch = async url => github(url.slice("https://api.github.com/repos/".length), {}, {
      headers: {"x-ratelimit-remaining": String((limit === 4 ? 4 : 60) - ++count)},
    })
    assert.equal(Object.keys(await enrich(repos, {}, {fetch, token: ""})).length, limit)
    assert.equal(count,limit)
  }
})
