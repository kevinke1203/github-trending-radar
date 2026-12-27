import { assertDay } from "./dates.mjs"

function validPath(repo) {
  return typeof repo === "string" &&
    /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?\/[a-z\d._-]{1,100}$/i.test(repo) &&
    !repo.split("/")[0].includes("--") && !/(?:\/\.{1,2}|\.git)$/i.test(repo)
}

function validRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).length !== 4) return false
  const { created, license, archived, description } = value
  if (created !== null) assertDay(created)
  return typeof archived === "boolean" &&
    (license === null || (typeof license === "string" && /^[A-Za-z0-9][A-Za-z0-9.+-]{0,79}$/.test(license))) &&
    (description === null || (typeof description === "string" && description.length <= 1024 &&
      !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(description)))
}

export function validateMetadata(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) || Object.getPrototypeOf(data) !== Object.prototype)
    throw new Error("Expected a repository metadata dictionary")
  const seen = new Set()
  for (const [repo, value] of Object.entries(data)) {
    const key = repo.toLowerCase()
    if (!validPath(repo) || seen.has(key) || !validRecord(value)) throw new Error("Invalid repository metadata")
    seen.add(key)
  }
  return data
}

// GitHub's creation date is UTC. Metadata is captured once and may differ from today's repository.
function fromGithub(body, key) {
  if (body?.private !== false || body.full_name?.toLowerCase() !== key) return
  if (body.created_at != null && (typeof body.created_at !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(body.created_at) ||
    new Date(body.created_at).toISOString() !== body.created_at.replace("Z", ".000Z"))) return
  const created = body.created_at?.slice(0, 10) ?? null
  const spdx = body.license?.spdx_id
  const license = !spdx || spdx === "NOASSERTION" || spdx === "NONE" ? null : spdx
  const description = body.description?.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ").trim() || null
  const record = { created, license, archived: body.archived, description }
  if (validRecord(record)) return record
}

// Fetch serially. A missing or rate-limited repository must never block the daily chart.
export async function enrich(repos, previous = {}, options = {}) {
  const result = { ...validateMetadata(previous) }
  const seen = new Set(Object.keys(result).map(repo => repo.toLowerCase()))
  const { fetch: request = globalThis.fetch, token = process.env.GH_TOKEN } = options
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "github-trending-radar" }
  if (token) headers.Authorization = "Bearer " + token
  const deadline = AbortSignal.timeout(30_000)
  let remaining = 10
  for (const repo of repos) {
    if (!remaining || deadline.aborted) break
    if (!validPath(repo)) continue
    const key = repo.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    remaining--
    try {
      const response = await request("https://api.github.com/repos/" + repo, {
        headers, redirect: "error", signal: AbortSignal.any([deadline, AbortSignal.timeout(5_000)]),
      })
      if (!response.ok) {
        await response.body?.cancel()
        if ([401, 403, 429].includes(response.status)) break
        continue
      }
      const record = fromGithub(await response.json(), key)
      if (record) result[repo] = record
      if (response.headers.get("x-ratelimit-remaining") === "0") break
    } catch {
      // Leave missing rows uncached so the next issue can retry without leaking request details.
      console.warn("Could not read public metadata for " + repo)
    }
  }
  return result
}
