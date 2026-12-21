import {createHmac,timingSafeEqual} from 'node:crypto'
export default async function billing(req,res){
 const {RAZORPAY_KEY_ID:key,RAZORPAY_KEY_SECRET:secret,MONTHLY_PLAN,QUARTERLY_PLAN,WELCOME_OFFER_ID,ANNUAL_PLAN}=process.env
 if(req.method!=='POST'||!key?.startsWith('rzp_test_')||!secret)return res.status(503).end()
 const {plan,razorpay_payment_id:p,razorpay_subscription_id:s,razorpay_signature:sig}=req.body||{}
 if(p&&s&&typeof sig==='string'){
 const expected=createHmac('sha256',secret).update(p+'|'+s).digest()
 const actual=Buffer.from(sig,'hex')
 if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return res.status(403).end()
 return res.json({verified:true})
 }
 const plan_id=plan==='monthly'?MONTHLY_PLAN:plan==='quarterly'?QUARTERLY_PLAN:plan==='annual'?ANNUAL_PLAN:null
 const welcome=req.body?.welcome===true
 if(welcome&&!WELCOME_OFFER_ID)return res.status(503).end()
 if(!plan_id)return res.status(400).end()
 const r=await fetch('https://api.razorpay.com/v1/subscriptions',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(key+':'+secret).toString('base64'),'Content-Type':'application/json'},body:JSON.stringify({plan_id,offer_id:welcome?WELCOME_OFFER_ID:undefined,total_count:plan==='monthly'?120:plan==='quarterly'?40:10})})
 if(!r.ok)return res.status(502).end()
 res.json({key,id:(await r.json()).id})
}
