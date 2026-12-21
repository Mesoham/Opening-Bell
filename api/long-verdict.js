import worker from '../dist/server/index.js'

export default async function longVerdict(req, res) {
 const symbol = String(req.query?.s || '')
 const result = await worker.fetch(new Request('https://localhost/api/long-verdict?s=' + encodeURIComponent(symbol), {
  headers: { cookie: String(req.headers.cookie || '') }
 }), process.env)
 res.status(result.status).json(await result.json())
}
