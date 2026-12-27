# 榜单说明与纠错

[今日、本周与本月涨星榜](./README.md) · [English](./README.en.md) · [日报归档](./archive/README.md)

## 首页的三张榜

每天从 starGrow 读取 GitHub Trending 的[日榜](https://stargrow.cn/zh/trending)、[周榜](https://stargrow.cn/zh/trending?since=weekly)和[月榜](https://stargrow.cn/zh/trending?since=monthly)。今日榜展示当天采集时的 “stars today”，日报归档保留前一天的快照。周榜和月榜直接使用 GitHub 显示的 “stars this week” 和 “stars this month”，不累加日榜。统计范围限于各自的 Trending 综合榜。

每榜只取新增 Star 大于零的项目，按新增量降序，同分保留原榜顺序，最多展示 10 个。点项目名打开 GitHub，点新增数打开 starGrow 仓库报告。三榜的原始顺序、总数和采集时间见 [periods.json](./data/periods.json)。如任一榜的日期或字段校验失败，首页保留上次成功更新的榜单和日期。

### 一句话介绍

优先使用 [guides.mjs](./src/guides.mjs) 中核对过的中英文简介。新项目先取公开的中文简介。只有英文简介时，工作流会按需下载 [OPUS-MT 英中翻译模型](https://huggingface.co/onnx-community/opus-mt-en-zh)（[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)），在运行器本机翻译第一句。自动生成的介绍随榜单保存在 `periods.json` 的 `notes` 中，重复上榜复用相同译文。欢迎提交更准确的说法。

本地重建不需要模型。要在本机同步新项目时启用自动翻译，先运行 `npm ci --prefix translator --ignore-scripts`。原文缺失或翻译不可用时，仅在项目描述明确指向某类工具时给出分类说明，其他项目标注用途待核实。

## 交互版

打开交互页先看今日榜，向下滚动可对比周榜和月榜。进入「日报」后可选择日期，切换涨星榜、潜力新星榜、持续热门榜和国产开源精选。把 `#rising`、`#lasting` 或 `#china` 加到交互页地址末尾可以直达对应榜单。

下载仓库并解压，用浏览器打开 [docs/index.html](./docs/index.html)。选择日期可回看往期，「项目库」按仓库去重并显示最近入选的一期。「收藏夹」只保存在当前浏览器。勾选两行的对比按钮，可以先看快照中的用途、许可和涨星情况，再决定是否去 starGrow 查询实时资料。跨期对比会标明不同的采集日期。

若要生成一个可以离线打开的独立文件，重建日报后运行 `npm run export`，将生成的 `radar.html` 保存在本机。网页文件已包含数据、脚本、封面和样式。页面本身不发起外部请求，只有点击外部链接时才打开对应网站。GitHub 上的 Markdown 日报可直接阅读，交互功能在 HTML 版提供。

## 日报里的四个榜单怎么算

从完整 GitHub Trending 快照选取候选项目，每榜最多十项，允许重复入选不同榜单。没有符合条件的项目时保留空榜，三个专题榜均排除已知归档项目。

| 榜单 | 范围 | 排序 |
| --- | --- | --- |
| 涨星榜 | 当日原榜，新增 Star 大于零 | 按新增量降序，同分保持原榜先后 |
| 潜力新星榜 | 总 Star 为 1 至 9,999，当日新增至少 30 颗且占当前总数至少 1%，排除新增超过总量的异常记录 | 新增占比、当日新增、原榜名次。占比使用当前总 Star 作分母，不是相对昨日的增长率 |
| 持续热门榜 | 截至当期连续上榜至少 3 天，最多看 7 天。缺快照或中途落榜均会中断 | 连续天数、首尾两次快照的 Star 总数差、原榜名次。净变化未知时排在同天数有记录的项目之后 |
| 国产开源精选 | 近 7 天在原榜出现，发起团队有项目级证据，GitHub 标注的许可在已确认清单中 | 同一仓库只取最近一次记录，先按上榜日期从近到远，再按当次新增、原榜名次排序 |

国产精选包括港澳团队，按项目发起来源收录。团队名链接到公开证据。每日程序按[来源表](./src/origins.mjs)和[许可清单](./src/boards.mjs)自动重排。新项目需依据首发公告、官方文档或原始版权信息补录，不根据中文简介、账号名或个人所在地推断。未核实来源、许可未识别或未列入清单的项目暂不收录。精选项目展示实际入榜日的数据。

各期的 `archive/YYYY-MM-DD.json` 里，`boards` 下的 `gainers`、`rising`、`lasting`、`china` 分别对应四榜。`position` 是榜内序号，`rank` 是原榜排名，`date` 是该条快照日期。新星榜的 `share` 为新增占比，持续热门榜的 `net` 为首尾净变化，国产精选的 `origin` 包含团队和来源链接。

## 本地构建

使用 Node.js 22.18 或更新版本。在仓库根目录执行下面的命令，可以离线重建全部日报。首次安装依赖需要网络。

```sh
npm ci --ignore-scripts
npm test
npm run build
```

## 更新和补发

```sh
npm run sync
npm run daily -- 2026-12-26
```

第一条命令刷新首页的三张榜和昨天的日报，也会尝试补齐归档起点之后最近七天缺少的日报。第二条命令只补发指定日期的日报，重新计算受影响的日榜、图表和归档。需要单独更新首页时运行 `node src/periods.mjs`。

GitHub Actions 每天北京时间 08:37 分别运行首页和日报更新。一个步骤失败时保留对应的旧版，另一个步骤可单独发布。任务会报告失败，便于排查。

[定时工作流](./.github/workflows/daily.yml)在默认分支运行，使用仓库内置的写入权限提交变更，无需配置个人密钥。也可以在 Actions 中手动运行 **Update daily radar**，留空取昨日，或在 `day` 填入已结束的日期。分支规则需要允许工作流提交。定时任务可能延后，详见 [GitHub 的调度说明](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)。

## 怎样核对数字

1. 在 [starGrow 历史日榜](https://stargrow.cn/zh/trending/history)打开同一天的记录，核对快照时间。今天的实时榜单会变化。
2. 对照 `data/YYYY-MM-DD.json`。`capturedAt` 用 UTC 保存，`date` 按北京时间划分。`rank` 是原榜名次，`stars` 是当时的总数，`gained` 沿用原榜显示的当日新增。缺失值保留为 `null`。
3. 从整张日榜中选取 `gained` 为正数的仓库，按新增量降序排列，平局时原榜名次靠前者优先，最多展示十项。覆盖范围仅限当期 Trending。项目当日是否上榜按完整名单判断。
4. 图中展示涨星榜前五名在最近七个自然日的原榜排名。上榜次数按仓库路径匹配，忽略大小写。更名、迁移后按新路径记录。没有前一日快照时跳过日间比较。
5. 连续上榜只计算截至当日的连续完整记录，最多七天。净变化为末次总数减首次总数。若缺少任一端点的总数则不展示净变化。回榜表示前一日未出现、近七天更早的快照中出现过。新上榜也可能包括更早出现的老项目。
6. [项目资料](./data/metadata.json) 记录公开 GitHub 仓库的创建日、许可证、归档状态和简介。每次联网最多补齐十个未缓存项目。限流或未识别时保留缺项。核对许可请查看原仓库的 LICENSE 文件。创建日按 UTC，不能由此推断首次公开的日期。

数据来自公开的中文 HTML 归档。若网页结构、日期或条数异常，或者全部增量都缺失或为零，脚本会报错并保留此前的日报。可先核对源页面，再检查 [解析器](./src/source.mjs) 和 [样本测试](./test/source.test.mjs)。整个仓库可用随附的 JSON 离线重建。

## 贡献方式

- 纠错时请给出日报日期、仓库名、原榜链接以及有出入的字段。
- 在 [guides.mjs](./src/guides.mjs) 添加中英文用途和试用建议，写明读者能实际检查的结果。没有人工说明时使用 GitHub 简介，缺失时链接到原文，不自动编造建议。
- 在 [picks.mjs](./src/picks.mjs) 中可以为当期的一个项目补充中英文选读，说明它能解决的具体问题。核实项目文档后运行 `npm run build`。不填时仍会自动发布数据摘要。选读不改变排名。
- 修改程序后运行测试并重新生成报告，避免手工编辑自动生成的 Markdown 和 SVG。提交前检查差异。

仓库名链接到原项目。榜单和报告链接指向维护方 starGrow 的公开页面，携带固定来源标记，用于区分日报的入口浏览量。生成器读取公开快照和 GitHub 公开项目资料，本地运行无需登录。MIT 许可适用于本仓库的原创代码和文档，收录项目各自的许可保持不变。

## Reproduce the reports

Open `docs/index.html` after downloading the project. Search, filter, bookmark or compare any two entries. Run `npm run export` for a self-contained offline reader. Editorial notes are optional. New projects fall back to GitHub descriptions when available.

Use Node.js 22.18 or later. Run `npm ci --ignore-scripts`, `npm test` and `npm run build` to rebuild from the checked-in JSON. Run `npm run daily` for yesterday in UTC+8, or pass a completed date with `npm run daily -- YYYY-MM-DD`. Backfills refresh affected seven-day windows without rolling back the homepage.

The homepage uses GitHub Trending’s own daily, weekly and monthly gains. Each chart ranks up to ten repositories by positive gains, breaking ties in their original order. The daily job refreshes all three charts at 08:37 UTC+8 and independently updates the previous day’s archive. Run `npm run sync` locally to refresh both. Use `node src/periods.mjs` for the homepage alone.

In the daily archive, rising stars have fewer than 10,000 stars and at least 30 daily gains representing at least 1% of their total. Staying power requires three consecutive chart days. China picks use a rolling seven-day window and require project-level evidence of origin and a recognized license. For corrections, include the date, repository, original chart and disputed field. Links to starGrow reports carry fixed referral tags for aggregate page-view counts.
