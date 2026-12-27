// Create a portable offline reader with no network requests until a visitor opens a link.
import { readFile, writeFile } from "node:fs/promises"

const load = (file, enc = "utf8") => readFile(new URL("../docs/" + file, import.meta.url), enc)
const css = (await load("radar.css")).replace("url(cover.png)", "url(data:image/png;base64," + await load("cover.png","base64") + ")")
const data = await load("issues.js")
const periods = await load("periods.js")
const html = (await load("index.html"))
  .replace('<link rel="stylesheet" href="radar.css">', () => "<style>" + css + "</style>")
  .replace('<script src="issues.js"></script>', () => "<script>" + data + "</script>")
  .replace('<script src="periods.js"></script>', () => "<script>" + periods + "</script>")
const js = await load("radar.js")
await writeFile(process.argv[2] || "radar.html", html.replace('<script src="radar.js"></script>',()=>"<script>"+js+"</script>"))
