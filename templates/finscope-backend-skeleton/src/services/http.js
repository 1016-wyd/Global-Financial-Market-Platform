export async function fetchJsonWithTimeout(url, ms, headers) {
  const ctrl = new AbortController()
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try { ctrl.abort() } catch {}
      reject(new Error("timeout"))
    }, ms)
  })
  try {
    const r = await Promise.race([fetch(url, { signal: ctrl.signal, headers }), timeout])
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return await r.json()
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchCsvTailWithTimeout(url, ms, maxLines) {
  const ctrl = new AbortController()
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try { ctrl.abort() } catch {}
      reject(new Error("timeout"))
    }, ms)
  })
  try {
    const r = await Promise.race([fetch(url, { signal: ctrl.signal, headers: { "user-agent": "FinScopeBackend/0.1", accept: "text/csv" } }), timeout])
    if (!r.ok) return null
    if (!r.body) return null
    const run = async () => {
      const dec = new TextDecoder("utf-8")
      let buf = ""
      let header = null
      const tail = []
      for await (const chunk of r.body) {
        buf += dec.decode(chunk, { stream: true })
        let idx
        while ((idx = buf.indexOf("\n")) >= 0) {
          const rawLine = buf.slice(0, idx)
          buf = buf.slice(idx + 1)
          const line = rawLine.replace(/\r$/, "")
          if (!line) continue
          if (!header) {
            header = line
            continue
          }
          tail.push(line)
          if (tail.length > maxLines) tail.shift()
        }
      }
      const last = dec.decode()
      if (last) buf += last
      const finalLine = buf.replace(/\r$/, "").trim()
      if (finalLine) {
        if (!header) header = finalLine
        else {
          tail.push(finalLine)
          if (tail.length > maxLines) tail.shift()
        }
      }
      if (!header) return null
      return [header, ...tail].join("\n")
    }
    return await Promise.race([run(), timeout])
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}
