import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { guides } from "./guides.mjs"

const run = promisify(execFile)
const dictionary = new Map(Object.entries(guides).map(([repo, entry]) => [repo.toLowerCase(),entry]))
const chinese = /[\u4e00-\u9fff]{2}/u
const clean = text => typeof text === "string" ? text.replace(/https?:\/\/\S+|<[^>]*>|@\S+/gi," ")
  .replace(/[\p{Cc}\p{Cf}<>|`]/gu," ").replace(/\s+/g," ").trim() : ""

function brief(text, limit) {
  const first = clean(text).split(/[。！？；]|[.!?;](?:\s|$)/u)[0].trim()
  if (first.length <= limit) return first
  const clause = first.split(/[，,]| [—–] /)[0]
  if (clause.length >= 6 && clause.length <= limit) return clause
  return Array.from(first).slice(0, limit-1).join("").trimEnd() + "…"
}

// The optional translator runs locally. No project text is sent to a hosted API.
async function translateLocally(sentences) {
  const cwd = fileURLToPath(new URL("../translator/",import.meta.url))
  if (process.env.RADAR_INSTALL_TRANSLATOR === "1") {
    await run("npm", ["ci","--ignore-scripts","--no-audit","--no-fund"], {cwd,timeout:90_000})
  }
  const proc = run(process.execPath, ["translate.mjs"], {cwd,timeout:100_000})
  proc.child.stdin.on("error", () => {})
  proc.child.stdin.end(JSON.stringify(sentences))
  return JSON.parse((await proc).stdout)
}

const categories = [
  [/\bspeech recognition\b/i, "把语音转换成文字"],
  [/\bvideo editor\b/i, "用于剪辑和编辑视频"],
  [/\bphoto management\b/i, "用于整理和管理照片"],
  [/\bcode review\b/i, "帮助开发者审查代码改动"],
  [/\bweb framework\b/i, "用来开发网站和网络应用"],
  [/\bweb browser\b/i, "用于浏览网页"],
  [/\btask manager\b/i, "用于查看和管理任务"],
  [/\bmarkdown editor\b/i, "编写和预览 Markdown 文档"],
  [/\bpassword manager\b/i, "集中管理账号和密码"],
  [/\blanguage model\b|\bllms?\b/i, "提供大语言模型相关工具"],
]

// Cache only uncurated copy for the projects visible on this edition.
export async function describeCharts(charts, {descriptions, previous, offline, translate = translateLocally}) {
  const projects = Object.values(charts).flatMap(chart => chart.projects)
  const notes = {}
  const pending = []
  for (const p of projects) {
    const key = p.repo.toLowerCase()
    if (dictionary.has(key) || notes[key]) continue
    const cached = previous?.notes?.[key]
    const original = descriptions.get(key) || ""
    const source = clean(original)
    const en = brief(source, 110)
    if (cached && (offline || !source || (cached.en === en && chinese.test(clean(cached.zh))))) {
      notes[key] = {zh:brief(cached.zh,40), en:brief(cached.en,110)}
      continue
    }
    const native = original.split(/\s+[·–—/]\s+|[|。！？]|[.!?]\s+/u).map(clean).find(part => chinese.test(part))
    const zh = native ? brief(native,40) : ""
    notes[key] = {zh, en}
    if (!offline && !chinese.test(zh) && /[a-z]{3}/i.test(en)) pending.push(key)
  }
  if (pending.length) {
    try {
      const translated = await translate(pending.map(key => notes[key].en))
      if (!Array.isArray(translated) || translated.length !== pending.length) throw new Error("Incomplete translations")
      pending.forEach((key,i) => {
        const zh = brief(translated[i],40)
        if (chinese.test(zh)) notes[key].zh = zh
      })
    } catch {
      console.warn("Optional English-to-Chinese translation unavailable. Using local descriptions.")
    }
  }
  for (const p of projects) {
    const key = p.repo.toLowerCase()
    const {zh, en} = dictionary.get(key) ?? notes[key]
    p.zh = chinese.test(zh) ? zh : categories.find(([pattern]) => pattern.test(en))?.[1] ?? "项目用途待核实，点仓库名查看原文"
    p.en = en || "See the repository for details"
  }
  return notes
}
