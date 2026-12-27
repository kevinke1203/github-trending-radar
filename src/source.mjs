import { parse } from "node-html-parser"
import { assertDay, beijingDay } from "./dates.mjs"

const github = "https://github.com/"
const repoPath = /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/[a-z\d._-]{1,100}$/i

function check(ok, message) {
  if (!ok) throw new Error(`日榜校验失败，${message}`)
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

function count(text, gain = false) {
  if (text === "—") return null
  if (gain) {
    check(text.startsWith("当日+"), "缺少当日新增标识")
    text = text.slice("当日+".length)
  }
  check(/^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(text), "星数格式异常")
  return Number(text.replaceAll(",", ""))
}

export function parseSnapshot(html, day) {
  assertDay(day)
  const doc = parse(html)
  check(one(doc, "h1").text.trim() === `${day} · GitHub 日榜`, "页面标题与请求日期不符")
  const note = one(doc, ".trend-note")
  const capturedAt = one(note, "time").getAttribute("datetime")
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
      gained: count(one(stats, '.trend-gain[title="当日新增 Star"]').text.trim(), true),
    }
  })
  return validateSnapshot({ date: day, capturedAt, projects }, day)
}

export async function fetchSnapshot(day) {
  assertDay(day)
  const url = `https://stargrow.cn/zh/trending/history/${day}`
  const response = await fetch(url, {
    headers: { Accept: "text/html", "User-Agent": "github-trending-radar" },
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw new Error(`无法读取 ${day} 日榜，HTTP ${response.status}`)
  return parseSnapshot(await response.text(), day)
}
