import { boardNames } from "./boards.mjs"

const number = n => n == null ? "—" : n.toLocaleString("en-US")
const signed = n => (n > 0 ? "+" : "") + number(n)
const link = (label, url) => `[${label}](${url})`
const repoLink = repo => link(repo.replaceAll("_", "\\_"), "https://github.com/" + repo)
const plain = value => String(value).replace(/https?:\/\/\S+/gi, "").replace(/\s+/g," ").trim()
  .replace(/[\\`*_{}[\]()<>|~!@#&]/g, c => "&#" + c.charCodeAt(0) + ";")

function site(en, label, path, content, query = {}) {
  const url = new URL(`https://stargrow.cn/${en ? "en" : "zh"}/${path}`)
  url.search = new URLSearchParams({...query, utm_source: "github", utm_medium: "referral",
    utm_campaign: "github-trending-radar", utm_content: content})
  return link(label, url)
}

export function home(charts, en = false) {
  const t = (zh, english) => en ? english : zh
  const sections = [
    ["daily", t("今日涨星榜","Today"), t("今日新增","Today’s gain"), t("查看完整日榜 →","Full daily chart →")],
    ["weekly", t("本周涨星榜","This week"), t("本周新增","Weekly gain"), t("查看完整周榜 →","Full weekly chart →")],
    ["monthly", t("本月涨星榜","This month"), t("本月新增","Monthly gain"), t("查看完整月榜 →","Full monthly chart →")],
  ]
  const anchor = title => "#" + title.toLowerCase().replaceAll(" ", "-")
  const lines = [
    t("# GitHub 涨星榜", "# GitHub Star Gainers"),
    [t(`${charts.daily.date} 更新`, `Updated ${charts.daily.date}`),
      ...sections.map(([,title]) => link(title, anchor(title))),
      link(t("日报归档", "Daily archive"), "./archive/README.md"),
      en ? link("中文", "./README.md") : link("English", "./README.en.md"),
    ].join("　·　"),
  ]
  for (const [period, title, gain, more] of sections) {
    lines.push("## " + title, [
      `| # | ${t("项目与用途","Repository & purpose")} | ${gain} | ${t("总 Star","Total stars")} | ${t("语言","Language")} |`,
      "|---:|:---|---:|---:|:---|",
      ...charts[period].projects.map((p, i) => {
        const value = site(en, "+" + number(p.gained), "report/" + p.repo, "report", {utm_term:period})
        return `| ${i+1} | ${repoLink(p.repo)}<br>${plain(t(p.zh,p.en))} | **${value}** | ${number(p.stars)} | ${plain(p.language ?? "—")} |`
      }),
    ].join("\n"), site(en, more, "trending", "board", period === "daily" ? {} : {since:period}))
  }
  lines.push(t("按 GitHub Trending 日榜、周榜和月榜的新增 Star 各取前 10。每天北京时间 08:37 更新，点新增数看趋势。",
    "Top 10 by stars gained on GitHub Trending’s daily, weekly and monthly charts. Updated daily at 08:37 UTC+8. Click a gain for its history."),
    [site(en, t("用 starGrow 对比推广前后数据","Compare launch results on starGrow"), "tools/campaign-compare","tools",{utm_term:"growth-review"}),
      link(t("数据","Data"), "./data/periods.json"), link(t("统计方法","Methodology"), "./CONTRIBUTING.md")].join("　·　"))
  return lines.join("\n\n") + "\n"
}

function status(p,en) {
  if (p.state === "back") return en ? "Returned" : "回榜"
  if (p.state === "new") return en ? "New to chart" : "新上榜"
  if (p.delta == null) return "—"
  return (p.delta === 0 ? "=" : (p.delta > 0 ? "↑" : "↓") + Math.abs(p.delta)) +
    (en ? ` · ${p.streak}d` : ` · 连续 ${p.streak} 天`)
}

function signals(issue,en) {
  const { leaders, rising, regulars, size, dates, newCount, backCount } = issue
  const top = leaders[0]
  const lines = [en
    ? `- **Most stars gained**　${repoLink(top.repo)} ranked #${top.rank} on Trending and led the ${size} projects with **+${number(top.gained)}** stars.`
    : `- **涨星第一**　${repoLink(top.repo)} 在原榜排第 ${top.rank}，新增 **${number(top.gained)}** 颗 Star，位居当期 ${size} 个项目之首。`]
  if (rising) lines.push(en
    ? `- **Biggest climb**　${repoLink(rising.repo)} rose **${rising.delta} places**, from #${rising.ranks[5]} to #${rising.rank}.`
    : `- **跃升最快**　${repoLink(rising.repo)} 从第 ${rising.ranks[5]} 升到第 ${rising.rank}，前进了 **${rising.delta} 位**。`)
  const regular = regulars[0]
  if (regular) {
    const range = dates[7 - regular.streak].slice(5) + " → " + dates[6].slice(5)
    const net = regular.net == null ? "" : en ? ` Net change between snapshots (${range}) **${signed(regular.net)}**.` : `两次快照之间（${range}）的 Star 净变化为 **${signed(regular.net)}**。`
    lines.push(en ? `- **Staying power**　${repoLink(regular.repo)} appeared ${regular.streak} days in a row.${net}`
      : `- **持续上榜**　${repoLink(regular.repo)} 连续 ${regular.streak} 天上榜。${net}`)
  }
  if (newCount !== null && newCount > 0) lines.push(en
    ? `- **Turnover**　${newCount} repositories were absent the previous day. ${backCount} had appeared earlier in our seven-day window.`
    : `- **榜单更替**　${newCount} 个项目昨天没有上榜，其中 ${backCount} 个在近七天的更早记录中出现过。`)
  return lines.join("\n")
}

function sections(issue, en, describe) {
  const t = (zh,english) => en ? english : zh
  const descriptions = {
    rising: t("总 Star 不满 1 万，当日新增至少 30 颗且占当前总量至少 1%。按新增占比排序。",
      "Under 10,000 stars with at least 30 gained and a share of at least 1%. Ranked by daily gain divided by current stars."),
    lasting: t("至少连续 3 天出现在 Trending。先看连续天数，再看首尾快照的 Star 总数之差，最多回看 7 天。",
      "At least three consecutive Trending appearances. Ties use the change in total stars between the first and last snapshots. Lookback capped at seven days."),
    china: t("近 7 天上榜且通过来源与许可筛选的中国团队项目，含港澳。按最近上榜日期、当次涨星数排序。点击团队名核对项目来源。",
      "Projects from verified teams in China, including Hong Kong and Macao. Sorted by last chart date, then daily gains. Team links lead to sources."),
  }
  const columns = {
    rising: t("新增 / 总 Star | 新增占比","Gain / Stars | Share"),
    lasting: t("连续上榜 | 区间净变化","Streak | Net change"),
    china: t("发起团队与许可证 | 上榜日 / 当日新增","Origin & license | Last seen / Gain"),
  }
  const cells = {
    rising: p => `+${number(p.gained)} / ${number(p.stars)} | **${p.share}**`,
    lasting: p => `**${p.streak}${t(" 天","d")}** | ${issue.dates[7-p.streak].slice(5)} → ${issue.day.slice(5)} · **${signed(p.net)}**`,
    china: p => `${link(plain(p.origin.name),p.origin.url)}<br>${p.license} | ${p.date} · ${signed(p.gained)}`,
  }
  return Object.entries(issue.boards).flatMap(([id,entries]) => {
    const title = "## " + boardNames[id][Number(en)]
    const empty = id === "lasting" && issue.observed < 3
      ? t("快照还不足 3 天，积累满 3 天后再比较。","Fewer than three daily snapshots are available.")
      : t("本期没有符合条件的项目。","No qualifying projects for this issue.")
    return [title, descriptions[id], entries.length ? [
      `| # | ${t("项目与用途","Repository & purpose")} | ${columns[id]} | ${t("分析","Activity")} |`,
      "|---:|:---|:---|:---|:---|",
      ...entries.map((p,i)=>`| ${i+1} | ${repoLink(p.repo)}<br>${describe(p)} | ${cells[id](p)} | ${site(en,t("趋势","Report"),"report/"+p.repo,"report",{utm_term:id})} |`),
    ].join("\n") : empty]
  })
}

export function digest(issue, { en = false, archived = false } = {}) {
  const { day, leaders, observed, capturedAt, note } = issue
  const clock = new Date(Date.parse(capturedAt) + 8 * 3600_000).toISOString().slice(11,16)
  const root = archived ? "../" : "./"
  const folder = archived ? "./" : "./archive/"
  const title = en ? "Trending Radar · GitHub Daily" : "开源雷达 · GitHub 涨星日报"
  const text = (zh,english) => en ? english : zh
  const report = (p,label) => site(en,label,"report/" + p.repo,"report")
  const describe = p => {
    const s = (en ? p.guide?.en : p.guide?.zh) || ""
    return plain(s.length > 100 ? s.slice(0,99) + "…" : s) || text("查看项目自述","Read the repository overview")
  }
  const nav = [
    link(text("今日、本周与本月涨星榜","Daily, weekly & monthly charts"), root + (en ? "README.en.md" : "README.md")),
    en && link("中文日报", folder + day + ".md"),
    link(text("往期日报","All issues"), folder + "README.md"),
    link(text("搜索、收藏与对比","Search, save & compare"), root + "CONTRIBUTING.md"),
    site(en,text("原榜与项目简介","Original chart"),"trending/history/" + day,"board"),
    site(en,text("今天的榜单","Live chart"),"trending","board"),
    site(en,text("分析我的仓库","Analyze a repository"),"tools/report","tools"),
  ].filter(Boolean).join("　·　")
  const pick = leaders.find(p => p.repo === issue.featured) ?? leaders[0]
  const intro = note ? text(note.zh,note.en) : describe(pick)
  const shortcuts = Object.values(boardNames).map(names => names[Number(en)])
    .map(name => link(name, "#" + name.toLowerCase().replaceAll(" ","-")))
  const lines = [
    `# ${title} · ${day}`, nav,
    [link(text("涨星榜","Star gainers"),en ? "#star-gainers" : "#涨星榜"), ...shortcuts].join("　/　"),
    `## ${note ? text("本期精选","Editor's pick") : text("项目速读","Spotlight")}　${repoLink(pick.repo)}`,
    intro,
    `**+${number(pick.gained)} Star**　·　${plain(pick.language ?? "—")}　·　Trending #${pick.rank}　·　${report(pick,text("看每周涨星与维护记录 →","Weekly stars and maintenance →"))}`,
    text("## 一分钟读榜","## In a minute"), signals(issue,en),
    text("## 涨星榜","## Star gainers"),
    [
      text("| # | 项目与用途 | 新增 Star | 原榜变化 | 分析 |","| # | Repository & purpose | Gained | Rank change | Activity |"),
      "|---:|:---|---:|:---|:---|",
      ...leaders.map((p,i) => `| ${i+1} | ${repoLink(p.repo)}<br>${describe(p)} | **+${number(p.gained)}** | ${status(p,en)} | ${report(p,text("趋势","Report"))} |`),
    ].join("\n"),
    ...sections(issue,en,describe),
    text("## 发版一周后，项目多了多少关注？","## What changed in the week after launch?"),
    text("发布前，用 starGrow 的增长对比工具保存仓库数据。七天后在同一浏览器里拉取最新数据，就能看到 Star、Fork 和关注者分别增加了多少，还能导出对比图，放进项目周报。",
      "Save a snapshot in starGrow before you publish. A week later, fetch the latest numbers in the same browser. Compare changes in stars, forks and followers, then export a chart for your project update."),
    site(en,text("免费制作推广前后对比图 →","Create a free before-and-after chart →"),"tools/campaign-compare","tools",{utm_term:"growth-review"}),
    text("> **维护方说明**　starGrow 维护本日报，也提供按数量计费的涨星服务。报价和分日明细便于核对预算，订单记录可查处理进度。榜单计算不读取订单数据。Star 数不能证明实际使用量，也不保证上榜。[GitHub 禁止虚假互动和自动加星](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies#4-spam-and-inauthentic-activity-on-github)。",
      "> **Publisher disclosure**　starGrow publishes this digest and offers a paid star service priced by quantity. Quotes and daily breakdowns help track costs, and order history shows progress. The rankings use no order data. Star counts do not establish adoption or guarantee a chart position. [GitHub prohibits inauthentic engagement and automated starring](https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies#4-spam-and-inauthentic-activity-on-github)."),
  ]
  const a = "alibaba/open-code-review", b = "anthropics/claude-code-action"
  if ([a,b].every(name => leaders.some(p => p.repo === name))) {
    lines.push(text("## 代码审查工具怎么选？","## Choosing a review workflow"),
      text("想让工具逐行检查变更，先看 open-code-review。需要在 GitHub 里通过评论交代任务，可以从 claude-code-action 的工作流示例入手。",
        "Start with open-code-review for line-level review. For tasks triggered by comments on GitHub, look at the workflow examples in claude-code-action."),
      site(en,text("对比两者的许可证、最近推送与待处理问题 →","Compare licenses, pushes and open issues →"),"tools/compare","compare",{a,b}))
  }
  lines.push(text("## 上手建议与仓库资料","## Try a project"),
    text("展开项目查看试用建议、许可标识和上榜记录。","Expand a project to find a task, license and chart history."))
  const projects = [...new Map([...leaders,...Object.values(issue.boards).flat()].map(p=>[p.repo.toLowerCase(),p])).values()]
  for (const [i,p] of projects.entries()) {
    const suggestion = text(p.guide?.tryZh,p.guide?.tryEn)
    const info = [
      plain(p.language ?? "—"), `★ ${number(p.stars)}`,
      text("创建于 ","Created ") + (p.created ?? "—"),
      p.license ?? text("许可未识别","License unknown"),
      p.archived && text("已归档","Archived"),
    ].filter(Boolean)
    lines.push([`<details><summary>${i+1}. <b>${p.repo}</b> · ${plain(p.language ?? "—")} · ★ ${number(p.stars)}</summary>`,
      suggestion ? `**${text("试一试","Try this")}**　${plain(suggestion)}` : describe(p),
      info.join("　·　"),
      p.date + "　·　" + text(`近 7 天上榜 **${p.appearances}/${p.ranks.filter(n=>n!==null).length}**　·　原榜第 ${p.rank} 名`,`On **${p.appearances}/${p.ranks.filter(n=>n!==null).length}** charts　·　Trending #${p.rank}`) +
        "　·　" + link(text("项目文档","README"), "https://github.com/" + p.repo + "#readme"),
      "</details>"].join("\n\n"))
  }
  lines.push(text("## 近七天排名轨迹","## Seven-day rank history"),
    `![${text("涨星领先项目的原榜名次","Trending ranks of the top gainers")}](${folder}${day}.svg)`,
    text(`近七天有 ${observed} 份快照。圆点表示未上榜，虚线表示缺记录。新上榜指昨天未出现，且观察期内未见更早记录。回榜指昨天未出现、此前上过榜。`,
      `${observed} charts available. A dot means off the chart and a dashed box means missing data. New entries were absent yesterday. Returners appeared earlier in this window.`),
    text("## 数据与订阅","## Data & subscriptions"),
    text(`starGrow 于北京时间 ${clock} 保存 [GitHub Trending](https://github.com/trending?since=daily) 日榜。四榜每天 08:37 更新前一天的数据。创建日按 UTC，许可证与归档状态取自首次采集。项目报告展示实时信息。`,
      `starGrow captured [GitHub Trending](https://github.com/trending?since=daily) at ${clock} UTC+8. Positive gains only, ties keep original rank. Creation dates use UTC. Licenses and archival status reflect the first lookup. Reports show live data.`),
    [link(text("四榜 JSON","Rankings JSON"),folder + day + ".json"),link(text("原榜 JSON","Source JSON"),root + "data/"+day+".json"),link(text("交互版与生成方法","Interactive guide"),root+"CONTRIBUTING.md"),
     link(text("开源周报 RSS","Weekly RSS"),"https://stargrow.cn/"+(en?"en":"zh")+"/weekly/rss.xml"), link("MIT",root+"LICENSE")].join("　·　"))
  return lines.join("\n\n") + "\n"
}

export function archive(issues) {
  const lines = ["# 开源雷达 · 往期日报", "", `[今日、本周与本月涨星榜](../README.md) · [最新一期](./${issues[0].day}.md) · [English](./latest.en.md)`]
  let month
  for (const {day, leaders, boards, featured} of issues) {
    if (month !== day.slice(0,7)) {
      month = day.slice(0,7)
      lines.push("", "## " + month, "", "| 日期 | 选读 | 涨星第一 | 新星 | 持续热门 | 国产精选 | 数据 |", "|:---|:---|:---|---:|---:|---:|:---|")
    }
    const top = leaders[0]
    lines.push(`| [${day}](./${day}.md) | ${repoLink(featured)} | ${repoLink(top.repo)} | [${boards.rising.length}](./${day}.md#潜力新星榜) | [${boards.lasting.length}](./${day}.md#持续热门榜) | [${boards.china.length}](./${day}.md#国产开源精选) | [JSON](./${day}.json) |`)
  }
  return lines.join("\n") + "\n"
}
