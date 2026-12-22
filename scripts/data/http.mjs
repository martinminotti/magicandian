const HEADERS = { 'User-Agent': 'Magicandian/1.0 (+https://github.com/martinminotti/magicandian)', Accept: 'application/json' }
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function getJson(url, init = {}, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url, { ...init, headers: { ...HEADERS, ...init.headers }, signal: AbortSignal.timeout(120_000) })
      if (!res.ok) throw Object.assign(new Error(`${res.status} ${url}`), { status: res.status })
      return await res.json()
    } catch (e) {
      if (i >= tries || (e.status >= 400 && e.status < 500 && e.status !== 429)) throw e
      await sleep(e.status === 429 ? 60_000 : 3000 * i)
    }
  }
}
