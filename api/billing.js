import { createHmac, timingSafeEqual } from 'node:crypto'

const PLANS = {
 monthly: { total_count: 120, days: 31 },
 quarterly: { total_count: 40, days: 93 },
 annual: { total_count: 10, days: 366 }
}

export default async function billing(req, res) {
 const {
  RAZORPAY_KEY_ID: key = '',
  RAZORPAY_KEY_SECRET: secret = '',
  BILLING_MODE: billingMode = '',
  MONTHLY_PLAN,
  QUARTERLY_PLAN,
  ANNUAL_PLAN,
  WELCOME_OFFER_ID
 } = process.env
 const isTest = key.startsWith('rzp_test_')
 const isLive = key.startsWith('rzp_live_') && billingMode === 'live'
 const mode = isLive ? 'live' : isTest ? 'test' : 'preview'
 if (req.method !== 'POST' || (!isTest && !isLive) || !secret) return res.status(503).end()

 const { plan, razorpay_payment_id: p, razorpay_subscription_id: s, razorpay_signature: sig } = req.body || {}
 if (p && s && typeof sig === 'string') {
  const expected = createHmac('sha256', secret).update(p + '|' + s).digest()
  const actual = Buffer.from(sig, 'hex')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return res.status(403).end()
  return res.json({ verified: true, mode })
 }

 const planMeta = PLANS[plan]
 const plan_id = plan === 'monthly' ? MONTHLY_PLAN : plan === 'quarterly' ? QUARTERLY_PLAN : plan === 'annual' ? ANNUAL_PLAN : null
 const welcome = req.body?.welcome === true
 if (welcome && !WELCOME_OFFER_ID) return res.status(503).end()
 if (!planMeta || !plan_id) return res.status(400).end()

 try {
  const payload = { plan_id, total_count: planMeta.total_count }
  if (welcome) payload.offer_id = WELCOME_OFFER_ID
  const r = await fetch('https://api.razorpay.com/v1/subscriptions', {
   method: 'POST',
   headers: { Authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64'), 'Content-Type': 'application/json' },
   body: JSON.stringify(payload),
   signal: AbortSignal.timeout(10000)
  })
  if (!r.ok) return res.status(502).end()
  const created = await r.json()
  return res.json({ key, id: created.id, plan, mode, welcomeApplied: welcome })
 } catch {
  return res.status(502).end()
 }
}
