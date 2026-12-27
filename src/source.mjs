import { parse } from "node-html-parser"
import { assertDay, beijingDay } from "./dates.mjs"

const github = "https://github.com/"
const repoPath = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/[a-z\d._-]{1,100}$/i

function check(ok, message) {
  if (!ok) throw new Error(`榜单校验失败，${message}`)
}

// Apply the same checks to newly collected rows and downloaded JSON archives.
export function validateSnapshot(snapshot, day) {
  assertDay(day)
  check(snapshot?.date === day && Object.keys(snapshot).length === 3, "日期或快照字段不匹配")
  const { capturedAt, projects } = snapshot
  const ms = Date.parse(capturedAt)
  const utc = Number.isFinite(ms) && new Date(ms).toISOString()
  check(utc && (capturedAt === utc || capturedAt === utc.replace(".000Z", "Z")) &&
    beijingDay(ms) === day, "采集时间与北京时间日期不符")
  check(Array.isArray(projects) && projects.length > 0 && projects.length <= 100, "项目数量异常")

  const seen = new Set()
  for (const [i, project] of projects.entries()) {
    const row = `第 ${i + 1} 行`
    check(project?.rank === i + 1 && Object.keys(project).length === 5, row + "排名或字段异常")
    const { repo, language, stars, gained } = project
    check(typeof repo === "string" && repoPath.test(repo) && !repo.split("/")[0].includes("--") &&
      !/(?:\/\.{1,2}|\.git)$/i.test(repo), row + "仓库路径无效")
    const key = repo.toLowerCase()
    check(!seen.has(key), row + "仓库重复")
    seen.add(key)
    check(language === null || (typeof language === "string" && language.trim() === language &&
      /^[\p{L}\p{N}.+#'()/_* -]{1,80}$/u.test(language)), row + "语言无效")
    check([stars, gained].every(n => n === null || (Number.isSafeInteger(n) && n >= 0)), row + "星数无效")
  }
  return snapshot
}

function one(parent, selector) {
  const matches = parent.querySelectorAll(selector)
  check(matches.length === 1, `应有一个 ${selector}，实际有 ${matches.length} 个`)
  return matches[0]
}

function count(text, prefix) {
  if (text === "—") return null
  if (prefix) {
    check(text.startsWith(prefix + "+"), `缺少${prefix}新增标识`)
    text = text.slice(prefix.length + 1)
  }
  check(/^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(text), "星数格式异常")
  return Number(text.replaceAll(",", ""))
}

export function parseSnapshot(html, day) {
  assertDay(day)
  const doc = parse(html)
  check(one(doc, "h1").text.trim() === `${day} · GitHub 日榜`, "页面标题与请求日期不符")
  return parseRows(doc, "当日", day)
}

const periods = {
  daily:   {unit:"日", prefix:"今日", query:""},
  weekly:  {unit:"周", prefix:"本周", query:"?since=weekly"},
  monthly: {unit:"月", prefix:"本月", query:"?since=monthly"},
}

export function parsePeriod(html, period, descriptions) {
  check(Object.hasOwn(periods, period), "周期无效")
  const doc = parse(html)
  const {unit, prefix, query} = periods[period]
  check(one(doc, "h1").text.trim() === "GitHub Trending " + unit + "榜", "周期标题不符")
  check(one(doc, '.trend-periods [aria-current="page"]').getAttribute("href") === "/zh/trending" + query, "所选周期不符")
  const chart = parseRows(doc, prefix)
  if (descriptions) {
    const rows = doc.querySelectorAll(".trend-board ol li.trend-row")
    for (const p of chart.projects) {
      const text = rows[p.rank - 1].querySelector(".trend-project p")?.text
      if (text) descriptions.set(p.repo.toLowerCase(), text.slice(0, 512))
    }
  }
  return chart
}

function parseRows(doc, prefix, day) {
  const note = one(doc, ".trend-note")
  const capturedAt = one(note, "time").getAttribute("datetime")
  if (!day) day = beijingDay(Date.parse(capturedAt))
  const total = note.text.trim().match(/^共\s*([1-9]\d*)\s*个项目/)
  const board = one(doc, ".trend-board ol")
  const rows = board.querySelectorAll("li.trend-row")
  check(total && Number(total[1]) === rows.length && rows.length === board.children.length, "榜单条数不符")

  const projects = rows.map(row => {
    const rankText = one(row, ".trend-rank").text.trim()
    const rank = Number(rankText)
    check(/^\d{1,3}$/.test(rankText) && row.id === `trending-${rank}`, "行标识与排名不符")
    const url = one(row, ".trend-project h2 a").getAttribute("href")
    check(url?.startsWith(github), "仓库链接来源异常")
    const stats = one(row, ".trend-stats")
    const language = one(stats, ".trend-language").text.trim()
    return {
      rank,
      repo: url.slice(github.length),
      language: language === "—" ? null : language,
      stars: count(one(stats, 'span[title="累计 Star"]').text.trim()),
      gained: count(one(stats, `.trend-gain[title="${prefix}新增 Star"]`).text.trim(), prefix),
    }
  })
  return validateSnapshot({ date: day, capturedAt, projects }, day)
}

export async function fetchSnapshot(day) {
  assertDay(day)
  return parseSnapshot(await readTrending("/history/" + day), day)
}

export async function fetchPeriod(period, descriptions) {
  check(Object.hasOwn(periods, period), "周期无效")
  return parsePeriod(await readTrending(periods[period].query), period, descriptions)
}

async function readTrending(path) {
  const url = "https://stargrow.cn/zh/trending" + path
  const response = await fetch(url, {
    headers: { Accept: "text/html", "User-Agent": "github-trending-radar" },
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw new Error(`无法读取 ${path} 榜单，HTTP ${response.status}`)
  return response.text()
}
