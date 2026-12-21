import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import worker from './dist/server/index.js'

// Load optional .env.local / .env without overriding already-set environment variables.
for (const file of ['.env.local', '.env']) {
 if (!fs.existsSync(file)) continue
 for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#')) continue
  const eq = trimmed.indexOf('=')
  if (eq < 1) continue
  const key = trimmed.slice(0, eq).trim()
  const val = trimmed.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2')
  if (key && process.env[key] === undefined) process.env[key] = val
 }
}

// Local file-backed KV adapter for PRO_ENTITLEMENTS (stored in gitignored .data/entitlements.json).
const storePath = path.join(process.cwd(), '.data', 'entitlements.json')
function loadStore() {
 try { return JSON.parse(fs.readFileSync(storePath, 'utf8')) } catch { return {} }
}
function saveStore(data) {
 fs.mkdirSync(path.dirname(storePath), { recursive: true })
 fs.writeFileSync(storePath, JSON.stringify(data, null, 2))
}
const env = {
 ...process.env,
 PRO_ENTITLEMENTS: {
  async get(key, opts) {
   const raw = loadStore()[key]
   if (raw === undefined) return null
   return opts?.type === 'json' ? raw : JSON.stringify(raw)
  },
  async put(key, value) {
   const data = loadStore()
   data[key] = typeof value === 'string' ? JSON.parse(value) : value
   saveStore(data)
  }
 }
}

const port = Number(process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : process.env.PORT || 3000)

http.createServer(async (req, res) => {
 try {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const body = chunks.length && !['GET', 'HEAD'].includes(req.method) ? Buffer.concat(chunks) : undefined
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) {
   if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v)
  }
  const host = req.headers.host || 'localhost:' + port
  const request = new Request('http://' + host + req.url, { method: req.method, headers, body })
  const r = await worker.fetch(request, env)
  const outHeaders = {}
  r.headers.forEach((v, k) => {
   if (k.toLowerCase() !== 'set-cookie') outHeaders[k] = v
  })
  const setCookies = typeof r.headers.getSetCookie === 'function' ? r.headers.getSetCookie() : []
  if (setCookies.length) outHeaders['Set-Cookie'] = setCookies
  res.writeHead(r.status, outHeaders)
  res.end(Buffer.from(await r.arrayBuffer()))
 } catch {
  res.writeHead(500, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ error: 'Local dev server error.' }))
 }
}).listen(port, '127.0.0.1', () => {
 console.log('Opening Bell dev server running at http://localhost:' + port)
})
