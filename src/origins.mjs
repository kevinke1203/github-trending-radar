// Project-level provenance for 国产开源精选, including Hong Kong and Macao teams.
// Check the original release, project authors or first-party copyright notice.
// Neither an account, a language nor a contributor's location qualifies a project.
// Recheck both the evidence and repository identity before adding transfer aliases.
const origins = new Map()

function register(repo, name, url, aliases = []) {
  const origin = Object.freeze({name, url})
  for (const path of [repo, ...aliases]) {
    const key = path.toLowerCase()
    if (origins.has(key)) throw new Error("Duplicate project origin: " + path)
    origins.set(key, origin)
  }
}

// These repositories explicitly credit the team in the linked source file.
function credit(repo, name, file = "main/LICENSE") {
  register(repo, name, "https://github.com/" + repo + "/blob/" + file)
}

// The project README describes the original internal tool and its public release.
register("alibaba/open-code-review", "阿里巴巴 Alibaba", "https://github.com/alibaba/open-code-review#readme")
register("opendatalab/MinerU", "上海人工智能实验室 OpenDataLab", "https://www.shlab.org.cn/news/5443982")

// HKUDS identifies its research group at https://github.com/HKUDS.
const hkuds = "香港大学 HKUDS"
credit("HKUDS/Vibe-Trading", hkuds, "main/pyproject.toml#L8-L10")
register("HKUDS/CatchMe", hkuds, "https://hkuds.github.io/CatchMe/")
register("HKUDS/LightRAG", "香港大学与北京邮电大学", "https://aclanthology.org/2025.findings-emnlp.568.pdf#page=1")

for (const project of ["3FS", "DeepSeek-R1", "DeepEP", "DeepGEMM", "FlashMLA", "DeepSeek-OCR"]) {
  credit("deepseek-ai/" + project, "深度求索 DeepSeek")
}
credit("deepseek-ai/DeepSeek-V3", "深度求索 DeepSeek", "main/LICENSE-CODE")
credit("deepseek-ai/deepseek-harness", "深度求索 DeepSeek", "master/LICENSE")

const qwen = "阿里云通义千问 Qwen"
register("QwenLM/Qwen3", qwen, "https://github.com/QwenLM/Qwen3")
for (const project of ["Qwen3-Coder", "qwen-code"]) {
  register("QwenLM/" + project, qwen,
    "https://www.alibabacloud.com/en/press-room/alibaba-unveils-cutting-edge-ai-coding-model-qwen3")
}

for (const project of ["deer-flow", "trae-agent", "flowgram.ai"]) {
  credit("bytedance/" + project, "字节跳动 ByteDance")
}
credit("Tencent/WeKnora", "腾讯 Tencent")
credit("Tencent/ncnn", "腾讯 Tencent", "master/LICENSE.txt")
credit("Tencent/MMKV", "腾讯 Tencent", "master/LICENSE.TXT")
credit("ant-design/ant-design", "蚂蚁集团 Ant UED", "master/LICENSE")
credit("antvis/G6", "支付宝 Alipay", "v5/LICENSE")
credit("antvis/X6", "支付宝 Alipay", "master/LICENSE")

// Both old paths resolved to the same GitHub repository IDs as the new paths.
// The affiliation is the originating team, not Apache's current governance.
register("apache/echarts", "百度 Baidu",
  "https://news.apache.org/foundation/entry/the-apache-software-foundation-announces71",
  ["ecomfe/echarts"]) // 9185792
register("apache/dubbo", "阿里巴巴 Alibaba",
  "https://dubbo.apache.org/en/overview/what/", ["alibaba/dubbo"]) // 4710920

export function originFor(repo) {
  return typeof repo === "string" ? origins.get(repo.toLowerCase()) ?? null : null
}
