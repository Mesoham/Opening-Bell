import worker from '../dist/server/index.js'

export default async function webhook(req, res) {
 const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {})
 const result = await worker.fetch(new Request('https://localhost/api/billing/webhook', {
  method: req.method,
  headers: {
   'content-type': 'application/json',
   'x-razorpay-signature': String(req.headers['x-razorpay-signature'] || '')
  },
  body: req.method === 'POST' ? raw : undefined
 }), process.env)
 res.status(result.status).json(await result.json())
}
