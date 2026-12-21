import worker from '../dist/server/index.js'

export default async function health(req, res) {
 const result = await worker.fetch(new Request('https://localhost/api/health'), process.env)
 res.status(result.status).json(await result.json())
}
