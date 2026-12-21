import worker from '../dist/server/index.js'

export default async function me(req, res) {
 const result = await worker.fetch(new Request('https://localhost/api/me', {
  headers: { cookie: String(req.headers.cookie || '') }
 }), process.env)
 res.status(result.status).json(await result.json())
}
