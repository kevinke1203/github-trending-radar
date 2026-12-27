const ink = "#103d34"
const white = "#f5f9ff"
const mint = "#ffbf7a"

function label(x, y, value, size = 15, fill = white, anchor = "start", weight = 500) {
  const text = String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
  return `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" font-weight="${weight}" fill="${fill}">${text}</text>`
}

function cell(x, y, rank) {
  const rect = `x="${x-22}" y="${y-15}" width="44" height="30" rx="6"`
  if (rank === null) return `<rect ${rect} fill="none" stroke="#455369" stroke-dasharray="3 4"/>`
  if (rank === 0) return `<rect ${rect} fill="#1d5145"/><circle cx="${x}" cy="${y}" r="2.5" fill="#aed5c8"/>`
  const fill = rank <= 3 ? mint : rank <= 10 ? "#9dd8bd" : "#366e64"
  return `<rect ${rect} fill="${fill}"/>` + label(x, y + 6, rank, 17, rank <= 10 ? ink : white, "middle", 700)
}

export function chart({ day, dates, leaders }) {
  const rows = leaders.slice(0, 5)
  const height = 147 + rows.length * 48
  const x = i => 452 + 52*i
  const elements = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="928" height="${height}" viewBox="0 0 928 ${height}" role="img" aria-labelledby="title desc">`,
    `<title id="title">GitHub Trending · ${day}</title>`,
    "<desc id=\"desc\">Top daily star gainers and their ranks over seven days. A dot means absent. A dashed box means missing data.</desc>",
    `<rect width="928" height="${height}" rx="16" fill="${ink}"/>`,
    '<g font-family="Arial, Helvetica, sans-serif">',
    '<g transform="translate(40 34)" fill="none" stroke="#94f2cb"><circle r="15" opacity=".55"/><circle r="8" opacity=".8"/><path stroke-width="3" d="M0 0L12 -12"/><circle cx="-9" cy="6" r="3" fill="#94f2cb"/></g>',
    label(70,42,"Trending Radar",24,white,"start",700),
    label(900,41,day,19,mint,"end",700),
    '<path d="M28 64H900" stroke="#31425d"/>',
    label(28,92,"REPOSITORY",14,"#adc0da","start",700),
    ...dates.map((date,i) => label(x(i),92,date.slice(5).replace("-","/"),14,i === 6 ? mint : "#adc0da","middle",600)),
    label(900,92,"STARS / DAY",14,"#adc0da","end",700),
  ]
  rows.forEach(({repo,ranks,gained}, i) => {
    const y = 122 + 48*i
    const [owner,name] = repo.split("/")
    const short = s => s.length > 32 ? s.slice(0,29) + "..." : s
    elements.push(label(28, y + 6, String(i + 1).padStart(2,"0"), 16, "#8fa8c8"),
      '<g font-family="Consolas, Menlo, monospace">',
      label(67, y - 5, short(owner), 13, "#adc0da"),
      label(67, y + 14, short(name), 17, white, "start", 700), "</g>",
      ...ranks.map((rank,j) => cell(x(j),y,rank)),
      label(900,y+7,"+" + gained.toLocaleString("en-US"),20,mint,"end",700))
  })
  elements.push(`<path d="M28 ${height - 46}H900" stroke="#31425d"/>`,
    label(28,height - 17,"Daily Trending rank",15,white,"start",600),
    '<g transform="translate(194 0)">',
    ...[mint,"#9dd8bd","#366e64"].map((c,i) =>
      `<rect x="${i*78}" y="${height-29}" width="12" height="12" rx="3" fill="${c}"/>` +
      label(i*78+20,height-17,["1-3","4-10","11+"][i],15,"#cfdef2")), "</g>",
    `<circle cx="444" cy="${height-23}" r="3" fill="#8496ad"/>`,
    label(456,height-17,"Off chart",15,"#cfdef2"),
    `<rect x="550" y="${height-30}" width="18" height="13" rx="3" fill="none" stroke="#8496ad" stroke-dasharray="3 3"/>`,
    label(578,height-17,"No snapshot",15,"#cfdef2"),
    label(900,height-17,"starGrow",16,white,"end",700),
    "</g>", "</svg>")
  return elements.join("\n") + "\n"
}
