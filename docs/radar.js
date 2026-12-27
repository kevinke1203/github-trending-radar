"use strict"
const issues = window.radarIssues || []
const periods = window.radarPeriods || {}
const $ = id => document.getElementById(id)
const esc = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;")
  .replaceAll('"',"&quot;").replaceAll("'","&#39;")
const count = n => n == null ? "—" : n.toLocaleString("en-US")
const paths = {
  daily: "M3 5h18v15H3z M3 10h18 M8 10v10",
  archive: "M3 4h18v5H3z M5 9v11h14V9 M10 13h4",
  star: "M12 2l3 6.5 7 1-5 5 .9 7-5.9-3.4-6 3.4 1-7-5-5 7-1z",
  saved: "M6 3h12v18l-6-4-6 4z",
  cal: "M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16 M8 14h2 M14 14h2 M8 17h2",
  search:"M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M16 16l6 6",
  trend:"M2 17l7-7 5 4 8-9 M15 5h7v7",
  external:"M6 18 18 6 M6 6h12v12",
  compare:"M8 3v18 M4 7l4-4 4 4 M16 21V3 M12 17l4 4 4-4",
  pulse:"M2 12h5l3-8 4 16 3-8h5",
  close:"M5 5l14 14M19 5 5 19",
  spark:"M11 3c0 6-3 9-9 9 6 0 9 3 9 9 0-6 3-9 9-9-6 0-9-3-9-9 M19 2v5 M16.5 4.5h5",
}
const icon = (name,w=17) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`
const dots = {Python:"#3879b6", JavaScript:"#e7bd20", TypeScript:"#3178c6", Go:"#05acc4", Rust:"#c27441", Dart:"#079bba", C:"#535964", HTML:"#dd5c29"}
const lang = p => `<span class="language"><i class="dot" style="background:${dots[p.language]||"#81998c"}"></i>${esc(p.language||"—")}</span>`
const key = p => p.repo.toLowerCase()
const short = p => p.repo.split("/")[1]
const names = {gainers:["涨星榜","Star gainers"],rising:["潜力新星榜","Rising stars"],lasting:["持续热门榜","Staying power"],china:["国产开源精选","China picks"]}
const datesByDay = new Map(issues.map(i=>[i.day,i.dates]))
const data = issues.map(i => Object.fromEntries(Object.entries({gainers:i.leaders,...i.boards})
  .map(([id,rows])=>[id,rows.map((p,n)=>({...p, day:p.date, dates:datesByDay.get(p.date), place:n+1, board:id}))])))
const every = new Map()
for (const day of data) for (const p of Object.values(day).flat()) {
  const old=every.get(key(p))
  if(!old || p.day>old.day)every.set(key(p),p)
}
const route=location.hash.slice(1)
let board=Object.hasOwn(names,route)?route:"gainers"
let saved = new Set()
try {
  const stored = JSON.parse(localStorage.getItem("radar:saved")||"[]")
  saved = new Set(stored.filter(s=>every.has(s)))
} catch {}
let page = "periods"
if(issues.length && ["daily","archive","saved"].includes(route))page=route
if(issues.length && Object.hasOwn(names,route))page="daily"
let index = 0, en = false, filter = "all", messageTimer
const selection = new Map()
const t = (cn,english) => en ? english : cn
const describe = p => esc((en ? p.guide.en : p.guide.zh) || t("查看仓库自述","See the repository overview"))
function site(path,content,extra={}) {
  const query = new URLSearchParams({...extra,utm_source:"github",utm_medium:"referral",utm_campaign:"github-trending-radar",utm_content:content})
  return "https://stargrow.cn/"+(en?"en":"zh")+"/"+path+"?"+esc(query)
}
const ext = (url,label,cls="") => `<a class="${cls}" href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`
const report = p => site("report/"+p.repo,"report",{utm_term:p.board})
const gh = p => "https://github.com/"+p.repo
const title = p => esc(p.repo.split("/")[0])+" / "+esc(short(p))
const source = () => page==="daily" ? data[index][board] : [...every.values()].filter(p=>page==="archive"||saved.has(key(p)))
const current = () => issues[index]

function navigation() {
  document.documentElement.lang = en ? "en" : "zh-CN"
  document.title = t("开源雷达","Trending Radar")+" · "+(page==="periods"?t("今日、本周和本月涨星榜","Daily, weekly and monthly star gains"):current().day)
  $("wordmark").textContent = t("开源雷达","Trending Radar")
  const labels = {periods:t("涨星榜","Rankings")}
  if(issues.length)Object.assign(labels,{daily:t("日报","Daily"),archive:t("项目库","Library"),saved:t("收藏夹","Saved")})
  $("navigation").innerHTML = Object.keys(labels).map(id =>
    `<button data-page="${id}" aria-current="${page===id}">${icon(id==="periods"?"trend":id)}${labels[id]}${id==="saved"&&saved.size?" · "+saved.size:""}</button>`).join("")
  document.querySelector(".date").hidden=page==="periods"
  $("cal").innerHTML = icon("cal")
  $("dates").innerHTML = issues.map((i,n)=>`<option value="${n}" ${n===index?"selected":""}>${i.day}</option>`).join("")
  $("dates").setAttribute("aria-label",t("选择日报日期","Choose issue date"))
  $("locale").textContent = t("EN","中文")
  $("boards").setAttribute("aria-label",t("切换榜单","Select ranking"))
  $("boards").innerHTML = page!=="daily" ? "" : Object.entries(names).map(([id,label],pos)=>
    `<button data-board="${id}" aria-pressed="${board===id}">${icon(["star","spark","pulse","archive"][pos],18)}<span>${t(...label)}</span><b>${data[index][id].length}</b></button>`).join("")
}

function periodTable(period) {
  const [title,full]={
    daily:[t("今日涨星榜","Today"),"完整日榜"],
    weekly:[t("本周涨星榜","This week"),"完整周榜"],
    monthly:[t("本月涨星榜","This month"),"完整月榜"],
  }[period]
  const snapshot=periods[period]
  const projects=snapshot?.projects?.slice(0,10) ?? []
  const maximum=projects[0]?.gained || 1
  const link=ext(site("trending","board",period==="daily"?{}:{since:period}),t(full,"Full chart")+icon("external",14))
  const rows=projects.map((p,i)=>{
    const [owner,repo]=p.repo.split("/")
    const name=ext(gh(p),`<span>${esc(owner)}/</span><wbr>${esc(repo)}`,"repo-link")
    const stats=site("report/"+p.repo,"report",{utm_term:period})
    const label=esc(p.repo+" "+gain(p)+t(" Star，查看增长趋势"," stars, view growth trend"))
    const purpose=esc(t(p.zh,p.en)||t("查看仓库自述","Read the project overview"))
    return `<tr><td>${i+1}</td><th scope="row">${name}</th><td class="period-purpose">${purpose}</td>
      <td><a href="${stats}" class="period-gain" aria-label="${label}" title="${label}" target="_blank" rel="noopener noreferrer"
        style="--share:${(100*p.gained/maximum).toFixed(2)}%">${gain(p)}</a></td>
      <td>${count(p.stars)}</td></tr>`
  }).join("")
  return `<section class="period-card" id="${period}">
    <div class="period-head"><h2 id="${period}-title">${title}${rows?`<small>TOP ${projects.length}</small>`:""}</h2>${link}</div>
    ${rows?`<table aria-labelledby="${period}-title">
      <thead><tr><th scope="col">#</th><th scope="col">${t("仓库","Repository")}</th><th scope="col" class="period-purpose">${t("一句话介绍","What it does")}</th><th scope="col">${t("新增 Star","Gained")}</th><th scope="col">${t("总 Star","Total")}</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <p>${t("更新于","Updated")} <time>${esc(snapshot.date)}</time></p>`
      :`<p class="empty">${t("暂时没有数据，请查看完整榜单。","No snapshot yet. Open the full chart for live data.")}</p>`}
  </section>`
}

function rankings() {
  $("periods").innerHTML=`<div class="period-intro"><h1>GitHub Trending</h1>
    <span>${t("按新增 Star 排序，点击新增数查看趋势","Ranked by stars gained. Select a gain to view its trend.")}</span></div>
    <div class="period-grid">${periodTable("daily")}${periodTable("weekly")}${periodTable("monthly")}</div>`
  document.querySelector("footer").innerHTML=`<span>Trending Radar · starGrow</span>
    ${ext(site("tools/report","tools"),t("分析我的仓库","Analyze a repository")+icon("external",15))}
    ${ext(site("tools/campaign-compare","tools",{utm_term:"growth-review"}),t("对比推广前后数据","Compare launch metrics")+icon("external",15))}`
}

function cover() {
  if (page!=="daily" || !source().length) {
    $("feature").replaceChildren()
    $("signals").replaceChildren()
    return
  }
  const issue=current()
  const isMain=board==="gainers"
  const p=isMain?source().find(i=>i.repo===issue.featured):source()[0]
  const headline=short(p)
  const blurb=isMain && issue.note ? esc(en?issue.note.en:issue.note.zh) : describe(p)
  const label=isMain?(issue.note?t("本期精选","Editor's pick"):t("本期发现","Spotlight")):t(...names[board])+" · 01"
  const metric={gainers:t("当日新增","on chart day"),rising:t("新增占比 ","Share ")+p.share,
    lasting:t("连续 "+p.streak+" 天",p.streak+" days straight"),china:p.date}[board]
  $("feature").innerHTML=`<div class="hero">
    <div class="eyebrow">${icon("spark",18)}${label} <span> / &nbsp; GITHUB TRENDING</span></div>
    <h1 class="${headline.length>15?"long":""}">${esc(headline)}</h1>
    <p>${blurb}</p>
    <div class="meta">${lang(p)} · ${icon("star",14)} ${count(p.stars)} · <b>${gain(p)} · ${metric}</b> · Trending #${p.rank}</div>
    <div class="actions">${ext(gh(p),t("打开仓库","View repository")+icon("external"),"btn primary")}
    ${ext(report(p),icon("trend")+t("查看增长趋势","Star history"),"btn")}</div></div>`
  if(!isMain){$("signals").replaceChildren();return}
  const {leaders,regular,rising}=issue
  const signals=[
    ["star",t("涨星最多","Most gained"),"+"+count(leaders[0].gained),leaders[0]],
    rising ? ["trend",t("跃升最快","Biggest climb"),"↑ "+rising.delta+t(" 位",""),rising]
      : ["trend",t("原榜第一","Top rank"),"#1",leaders.find(x=>x.rank===1)],
    regular ? ["pulse",t("连续上榜","On chart"),regular.streak+t(" 天"," days"),regular]
      : ["pulse",t("榜单样本","Chart size"),issue.size+t(" 个"," repos"),null],
  ]
  $("signals").innerHTML=signals.map(([i,label,n,item])=>{
    const inner=`<span class="orb">${icon(i,22)}</span><span><span class="signal-label">${label} <b>${n}</b></span><span class="signal-name">${item?esc(short(item)):t("查看完整原榜","Full chart")}</span></span>`
    return item&&leaders.some(p=>p.repo===item.repo)
      ? `<button class="signal" data-focus="${item.repo}">${inner}</button>`
      : ext(item?report(item):site("trending/history/"+issue.day,"board"),inner,"signal")
  }).join("")
}

function state(p) {
  if(board==="rising")return `<b>${p.share}</b><small>${t("新增占比","Gain share")}</small>`
  if(board==="lasting")return `<b>${p.streak}${t(" 天"," days")}</b><small>${t("净变化 ","Net ")}${p.net>0?"+":""}${count(p.net)}</small>`
  if(board==="china")return `${p.day}<small>${esc(p.license)}</small>`
  if (p.state==="unknown") return t("缺前日记录","No prior data")
  if (p.state==="new") return t("新上榜","New entry")
  if (p.state==="back") return t("回榜","Returned")
  const delta=p.delta===0?t("持平","No change"):(p.delta>0?"↑ ":"↓ ")+Math.abs(p.delta)
  return delta+`<small>${t("连续 "+p.streak+" 天",p.streak+" in a row")}</small>`
}

function gain(p) {
  return (p.gained>0?"+":"")+count(p.gained)
}

function criteria() {
  if(page!=="daily")return ""
  switch(board) {
    case "rising":return t("总 Star 少于 1 万，当日新增至少 30 颗且占当前总量至少 1%。用新增数除以当前总数，从高到低排列。","Under 10,000 stars and at least 30 gained. Ranked by gains as a share of current stars, with a 1% minimum.")
    case "lasting":return t("连续上榜至少 3 天，最多统计 7 天。天数相同看首尾快照的 Star 总数之差，缺一天就中断。","At least 3 consecutive chart days, capped at 7. Ties use the change between endpoint totals. Missing days break streaks.")
    case "china":return t("近 7 天上榜且通过来源与许可筛选的中国团队项目，含港澳。按最近上榜日和当次涨星数排序，点击团队名称核对来源。","Verified projects from teams in China, including Hong Kong and Macao, with recognized licenses. Sorted by latest chart date, then stars gained.")
    default:return ""
  }
}

function details(p) {
  const task=en?p.guide.tryEn:p.guide.tryZh
  const net=p.net==null?"":`<p>${p.dates[7-p.streak]} → ${p.day}　${t("两次快照间 Star 净变化","Net change in stars")} <b>${p.net>0?"+":""}${count(p.net)}</b></p>`
  const history=p.ranks.map((n,i)=>`<span class="day ${n===null?"missing":n===0?"off":""}">${p.dates[i].slice(5)}<b>${n?"#"+n:n===0?t("未上榜","Off"):t("缺数据","N/A")}</b></span>`).join("")
  return `<details><summary>${task?t("怎么试用","Try it"):t("项目资料","Details")} · ${t("上榜记录","Rank history")}</summary><div class="more">
    ${task?`<p><b>${t("先试这一件事","First step")}　</b>${esc(task)}</p>`:""}
    <div class="stats">${t("创建于","Created")} ${p.created||"—"} (UTC)　·　${esc(p.license||t("许可未识别","Unknown license"))}　·　${p.day} Trending #${p.rank} ${p.archived?t(" · 已归档"," · Archived"):""}</div>
    <div class="history">${history}</div>${net}
    ${ext(gh(p)+"#readme",t("项目文档","README")+icon("external",14))}　 ${ext(report(p),t("查看每周 Star、Fork 和维护动态","Explore weekly stars, forks and activity")+icon("external",14))}
    </div></details>`
}
function action(p,kind) {
  const isBook=kind==="book"
  const on=isBook?saved.has(key(p)):selection.has(key(p))
  const label=(isBook?(on?t("取消收藏","Unsave"):t("收藏","Save")):(on?t("移出对比","Remove from comparison"):t("加入对比","Compare")))+" "+p.repo
  return `<button class="icon ${kind}" data-${kind}="${key(p)}" aria-pressed="${on}" aria-label="${label}" title="${label}">${icon(isBook?"saved":"compare",18)}</button>`
}

function rows() {
  const q=$("q").value.trim().toLowerCase()
  const type=$("languages").value
  const daily=page==="daily"
  const list=source().filter(p=>(!type||p.language===type)&&
    [p.repo,p.language,p.guide.zh,p.guide.en,p.license,p.origin?.name].join(" ").toLowerCase().includes(q))
  const filters=daily&&board!=="gainers"?{all:t("全部","All")}:{all:t("全部","All"),new:t("新上榜","New"),repeat:t("连续上榜","Streaks"),back:t("回榜","Returned")}
  const hint=daily?(board==="gainers"?t("按当日新增 Star 排序","Ranked by stars gained"):current().day):t("每个仓库显示最近入选的一期","Most recent entry per repository")
  $("tabs").innerHTML=Object.entries(filters).map(([id,label])=>
    `<button data-filter="${id}" aria-pressed="${filter===id}">${label} ${id==="all"?list.length:list.filter(p=>p.state===id).length}</button>`).join("")+
    `<span class="hint">${hint}</span>`
  const selected=list.filter(p=>filter==="all"||p.state===filter)
  const field=daily?{gainers:t("原榜变化","Movement"),rising:t("新增占比","Gain share"),lasting:t("连续上榜","Streak"),china:t("上榜日 / 许可","Date / License")}[board]:t("入选日期","Chart date")
  const legend=`<div class="data legend"><span style="text-align:center">#</span><span>${t("项目 / 用途","Project / Purpose")}</span><span>${t("主要语言","Language")}</span><span>${t("新增 / 总计","Gain / Total")}</span><span>${field}</span><span style="text-align:right">${t("趋势 / 对比 / 收藏","More")}</span></div>`
  if(daily&&!source().length){
    const reason=board==="lasting"&&current().observed<3?t("不足 3 天快照，暂时不能判断连续热门。","Fewer than three snapshots are available."):t("本期没有符合条件的项目。","No qualifying projects this time.")
    $("list").innerHTML=`<div class="empty">${reason}<br><button class="btn" data-board="gainers">${t("查看涨星榜","Star gainers")}</button></div>`
    return
  }
  $("list").innerHTML=selected.length?legend+selected.map(p=>`<article class="row ${p.place<=3?"podium":""}" data-row="${key(p)}">
    <div class="data"><span class="rank">${String(p.place).padStart(2,"0")}</span>
    <div class="project"><div>${ext(gh(p),`<span>${esc(p.repo.split("/")[0])} / </span>${esc(short(p))}`)}
    <p class="summary">${describe(p)}</p>${p.origin?ext(esc(p.origin.url),esc(p.origin.name)+icon("external",13),"origin"):""}</div></div>${lang(p)}
    <div class="gained">${gain(p)}<span class="total">★ ${count(p.stars)}</span></div>
    <div class="state">${daily?state(p):`<button data-issue="${p.day}">${p.day}</button>`}</div>
    <div class="cell-actions">${ext(report(p),t("趋势","Stats")+icon("external",14))}${action(p,"compare")}${action(p,"book")}</div></div>
    ${details(p)}</article>`).join(""):`<div class="empty">${page==="saved"&&!saved.size?t("收藏感兴趣的项目，之后可以在这里对比。","Save projects to compare them here."):t("没有匹配的项目","No matches")}<br><button class="btn" data-reset>${t("返回全部项目","Show all")}</button></div>`
}

function showSelection() {
  const p=[...selection.values()]
  $("selection").hidden=!p.length
  $("selection").innerHTML=`<span>${p.map(x=>esc(short(x))).join("  /  ")}</span>${p.length===2?`<button class="btn" data-open>${t("对比这两个","Compare")}</button>`:`<span>${t("再选一个项目","Select one more")}</span>`}<button data-clear aria-label="${t("清空","Clear")}">${icon("close")}</button>`
}

function compare() {
  const pair=[...selection.values()]
  const [a,b]=pair
  const fields=[
    [t("仓库","Repository"),p=>ext(gh(p),title(p))],
    [t("用途","Purpose"),describe],
    [t("快照日期","As of"),p=>p.day],
    [t("当日新增","Gained"),gain],
    [t("总 Star","Stars"),p=>count(p.stars)],
    [t("上榜次数","Appearances"),p=>p.appearances+" / "+p.ranks.filter(x=>x!==null).length],
    [t("许可证","License"),p=>esc(p.license||"—")],
    [t("语言","Language"),lang],
    [t("创建日","Created"),p=>p.created||"—"],
  ]
  $("compare").innerHTML=`<div class="compare-head"><h2>${t("仓库对比","Compare repositories")}</h2><button class="icon" data-close aria-label="${t("关闭","Close")}">${icon("close",22)}</button></div>
    <table>${fields.map(([field,value])=>`<tr><th>${field}</th>${pair.map(p=>`<td>${value(p)}</td>`).join("")}</tr>`).join("")}</table>
    <p>${a.day!==b.day?t("这两份快照来自不同日期，不能直接比较当天热度。","Different snapshot dates. Daily gains are not directly comparable."):t("上榜次数按近七天有快照的日期计算。","Appearances count available charts in the last seven days.")}</p>
    ${ext(site("tools/compare","compare",{a:a.repo,b:b.repo}),t("去 starGrow 对比最新维护情况","Compare live activity at starGrow")+icon("external"),"btn primary")}`
  $("compare").showModal()
}

function render(reset=false) {
  if (reset) {filter="all";$("q").value=""}
  const previous=reset?"":$("languages").value
  navigation()
  cover()
  $("reader").hidden=page==="periods"
  $("periods").hidden=page!=="periods"
  if(page==="periods") {
    $("selection").hidden=true
    rankings()
    return
  }
  $("periods").replaceChildren()
  $("criteria").textContent=criteria()
  $("heading").innerHTML=(page==="daily"?t(...names[board])+(source().length?" <small>TOP "+source().length+"</small>":""):
    page==="archive"?t("全部项目","All projects"):t("我的收藏","Saved projects"))
  $("glass").innerHTML=icon("search",16)
  $("q").placeholder=t("搜索项目或用途","Search projects")
  $("q").setAttribute("aria-label",$("q").placeholder)
  $("languages").setAttribute("aria-label",t("筛选语言","Filter languages"))
  $("languages").innerHTML=`<option value="">${t("全部语言","All languages")}</option>`+
    [...new Set(source().map(p=>p.language).filter(Boolean))].sort().map(s=>`<option ${s===previous?"selected":""}>${esc(s)}</option>`).join("")
  rows()
  showSelection()
  $("end").innerHTML=ext(site("trending/history/"+current().day,"board"),t("查看 "+current().day+" 完整日榜","Full chart for "+current().day)+icon("external"))+
    ext(site("tools/report","tools"),t("分析自己的仓库","Analyze your repository")+icon("external"))
  $("review").hidden=page!=="daily"
  $("review").innerHTML=`<h3>${t("发版一周后，项目多了多少关注？","What changed in the week after launch?")}</h3>
    <p>${t("发布前保存仓库数据，七天后在同一浏览器中对比 Star、Fork 和关注者的变化，导出项目周报配图。","Save a snapshot before launch. A week later, compare stars, forks and followers in the same browser and export a chart for your project update.")}</p>
    ${ext(site("tools/campaign-compare","tools",{utm_term:"growth-review"}),t("免费制作推广前后对比图","Create a free before-and-after chart")+icon("external"))}
    <p class="disclosure">${t("维护方 starGrow 也提供按数量计费的涨星服务。报价与分日明细便于核对预算，订单记录可查处理进度。榜单计算不读取订单数据。Star 数不能证明实际使用量，也不保证上榜。GitHub 禁止虚假互动和自动加星。","Publisher starGrow also offers a paid star service priced by quantity. Quotes and daily breakdowns help track costs, and order history shows progress. Rankings use no order data. Stars do not establish adoption or guarantee a chart position. GitHub prohibits inauthentic engagement and automated starring.")}</p>`
  $("method").innerHTML=`<details><summary>${t("数据来源和排名规则","Sources and methodology")}</summary><p>${t("数据来自 starGrow 保存的 GitHub Trending 日榜快照。正增量从高到低排序，平局按原榜顺序。原榜变化与前一天比较。前一天未出现的项目中，近七天曾经上榜的标为回榜，其余标为新上榜。缺快照的日期不作比较。连续上榜最多统计七天。","Charts use GitHub Trending snapshots from starGrow. Positive daily gains are ranked first, with ties in original order. A return means a repository appeared in the seven-day window but not yesterday. Missing dates break streaks. Streaks are capped at seven days.")}</p>
    <p>${t("创建日使用 UTC。许可证和归档状态取自首次查询 GitHub 时的公开资料。收藏只保存在当前浏览器。站外报告展示实时数据，链接包含固定来源标记。","Creation dates are UTC. License and archival information comes from the first GitHub lookup. Saves stay in your browser. External reports are live and links carry fixed referral tags.")}</p></details>`
  $("listing").querySelector("h2").tabIndex=-1
  document.querySelector("footer").innerHTML=`<span>Trending Radar · starGrow</span>${ext(site("trending","board"),t("查看今天的 Trending","Live Trending")+icon("external"))}${ext("https://stargrow.cn/"+(en?"en":"zh")+"/weekly/rss.xml",t("订阅开源周报 RSS","Weekly RSS"))}`
}

function go(target) {
  page=target
  try{history.replaceState(null,"","#"+(page==="daily"?board:page))}catch{}
  render(true)
  window.scrollTo(0,0)
}
function notice(text) {
  clearTimeout(messageTimer)
  $("notice").textContent=text
  $("notice").hidden=false
  messageTimer=setTimeout(()=>{$("notice").hidden=true},2500)
}
$("q").oninput=rows
$("languages").onchange=rows
$("dates").onchange=e=>{index=Number(e.target.value);go("daily")}
$("locale").onclick=()=>{en=!en; render()}
document.addEventListener("click",event=>{
  const el=event.target.closest("button,[data-page]")
  if(!el)return
  const d=el.dataset
  if (d.page) {event.preventDefault();if(d.page==="daily")board="gainers";go(d.page)}
  if(d.board){board=d.board;go("daily")}
  if (d.issue) {index=issues.findIndex(i=>i.day===d.issue);board=every.get(el.closest(".row").dataset.row).board;go("daily")}
  if (d.filter) {filter=d.filter;rows()}
  if ("reset" in d) go(page==="saved"&&!saved.size?"archive":page)
  if (d.focus) {
    render(true)
    const row=[...document.querySelectorAll(".row")].find(r=>r.dataset.row===d.focus.toLowerCase())
    if (row) {row.querySelector("details").open=true;row.scrollIntoView({block:"center"})}
  }
  if (d.book||d.compare) {
    const id=d.book||d.compare
    const p=source().find(item=>key(item)===id)
    if(d.book){
      if(saved.has(id))saved.delete(id)
      else saved.add(id)
      try{localStorage.setItem("radar:saved",JSON.stringify([...saved]))}
      catch{notice(t("收藏仅在当前页面有效","Saved for this session only"))}
      navigation()
      if(page==="saved"){render();return}
      el.outerHTML=action(p,"book")
    } else {
      if(selection.has(id))selection.delete(id)
      else if(selection.size<2)selection.set(id,p)
      else {notice(t("请先移除一个已选项目","Remove one selected project first"));return}
      el.outerHTML=action(p,"compare")
      showSelection()
    }
  }
  if("clear" in d){selection.clear();showSelection();rows()}
  if("open" in d)compare()
  if("close" in d)$("compare").close()
})
render()
