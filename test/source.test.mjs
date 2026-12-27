import assert from "node:assert/strict"
import test from "node:test"
import { fetchPeriod, fetchSnapshot, parsePeriod, parseSnapshot, validateSnapshot } from "../src/source.mjs"

const day = "2026-07-01"
const capturedAt = "2026-06-30T16:00:00.000Z"

function row(rank, repo, language, stars, gained) {
  return `<li class="trend-row" id="trending-${rank}">
    <span class="trend-rank">0${rank}</span>
    <div class="trend-project">
      <h2><a href="https://github.com/${repo}">project</a></h2>
      <p>Ignore descriptions, links and other text.</p>
    </div>
    <div class="trend-stats">
      <span class="trend-language"><i></i>${language}</span>
      <span title="累计 Star"><svg></svg>${stars}</span>
      <span title="Fork">12</span>
      <span class="trend-gain" title="当日新增 Star">${gained}</span>
    </div>
  </li>`
}

const html = `<h1>${day} · GitHub 日榜</h1>
  <div class="trend-board"><ol>
    ${row(1, "dev-1/C_Example", "C++", "12,345", "<em>当日</em>+0")}
    ${row(2, "Code/repo.js", "—", "—", "<em>当日</em>+1,333")}
    ${row(3, "demo/sample", "C#", "0", "—")}
  </ol></div>
  <div class="trend-note">共 3 个项目<time dateTime="${capturedAt}"></time></div>`

const snapshot = {
  date: day, capturedAt,
  projects: [
    { rank: 1, repo: "dev-1/C_Example", language: "C++", stars: 12345, gained: 0 },
    { rank: 2, repo: "Code/repo.js", language: null, stars: null, gained: 1333 },
    { rank: 3, repo: "demo/sample", language: "C#", stars: 0, gained: null },
  ],
}

test("extracts only public metrics in source order, distinguishing missing values from zero", () => {
  assert.deepEqual(parseSnapshot(html, day), snapshot)
  assert.deepEqual(validateSnapshot(snapshot, day), snapshot)
})

test("live daily, weekly and monthly figures must match the title, active tab and gain labels", async t => {
  const request = t.mock.method(globalThis,"fetch",async () => assert.fail("Unexpected request"))
  await assert.rejects(fetchPeriod("yesterday"))
  assert.equal(request.mock.callCount(),0)
  for (const [period, unit, prefix] of [["daily","日","今日"],["weekly","周","本周"],["monthly","月","本月"]]) {
    const path = "/zh/trending" + (period === "daily" ? "" : "?since=" + period)
    const page = html.replace(day + " · GitHub 日榜", "GitHub Trending " + unit + "榜")
      .replaceAll("当日", prefix) +
      `<div class="trend-periods"><a href="${path}" aria-current="page"></a></div>`
    request.mock.mockImplementationOnce(async url => {
      assert.equal(url, "https://stargrow.cn" + path)
      return new Response(page)
    })
    const descriptions = new Map()
    assert.deepEqual(await fetchPeriod(period,descriptions),snapshot)
    assert.match(descriptions.get("dev-1/c_example"),/Ignore descriptions/)
    assert.throws(() => parsePeriod(html,period))
    assert.throws(() => parsePeriod(page.replace(unit + "榜","年榜"),period))
    assert.throws(() => parsePeriod(page.replace(path,"/zh/trending/history"),period))
    assert.throws(() => parsePeriod(page.replace(prefix+"新增","当日新增"),period))
    assert.throws(() => parsePeriod(page.replace("<em>"+prefix,"<em>当日"),period))
  }
})

test("rejects broken pages, malformed counts, wrong dates, links and duplicate rows", () => {
  for (const [from, to] of [
    [day, "2026-06-30"], [capturedAt, "2026-06-30T15:59:59.999Z"],
    ["共 3", "共 2"], ["trending-2", "trending-1"], ["02</span>", "01</span>"],
    ["累计 Star", "Fork"], ["trend-language", "missing"], ["当日新增 Star", "今日新增 Star"],
    ["12,345", "12,34"], ["12,345", ""], ["12,345", "1.2k"], ["+1,333", "-1"],
    ["github.com/", "github.com.evil.example/"], ["Code/repo.js", "dev-1/c_example"],
  ]) {
    assert.throws(() => parseSnapshot(html.replace(from, to), day), undefined, from)
  }
})

test("offline files must match the same schema and represent valid calendar dates", () => {
  assert.throws(() => validateSnapshot(snapshot, "2026-02-30"))
  assert.throws(() => validateSnapshot(snapshot, "2026-07-02"))
  for (const changes of [
    { projects: [] }, { projects: [...snapshot.projects].reverse() },
    { capturedAt: "2026-06-31T03:00:00.000Z" }, { capturedAt: "2026-07-01" },
    { capturedAt: "2026-07-01T16:00:00Z" }, { extra: "metadata" },
  ]) {
    assert.throws(() => validateSnapshot({ ...snapshot, ...changes }, day))
  }
  for (const changes of [
    { repo: "dev/.." }, { repo: "dev/foo.git" }, { repo: "dev/foo?q" }, { repo: "dev/foo/issues" },
    { repo: "dev--1/foo" }, { language: "C|Java" }, { language: "" }, { language: "<img>" },
    { stars: -1 }, { stars: "100" }, { gained: 0.1 }, { gained: 2 ** 53 }, { description: "text" },
  ]) {
    const projects = [{ ...snapshot.projects[0], ...changes }]
    assert.throws(() => validateSnapshot({ ...snapshot, projects }, day))
  }
})

test("only reads the requested public archive and propagates failures", async t => {
  const request = t.mock.method(globalThis, "fetch", async () => new Response(html))
  await assert.rejects(fetchSnapshot("../today"))
  assert.equal(request.mock.callCount(), 0)
  assert.deepEqual(await fetchSnapshot(day), snapshot)
  const [url, options] = request.mock.calls[0].arguments
  assert.equal(url, `https://stargrow.cn/zh/trending/history/${day}`)
  assert.equal(options.redirect, "error")
  request.mock.mockImplementationOnce(async () => new Response("missing", { status: 404 }))
  await assert.rejects(fetchSnapshot(day), /404/)
  request.mock.mockImplementationOnce(async () => { throw new Error("offline") })
  await assert.rejects(fetchSnapshot(day), /offline/)
})
