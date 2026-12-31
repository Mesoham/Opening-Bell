const positive = n => Number.isFinite(n) && n > 0
const sessionSecond = t => (t + 19800) % 86400

const PLANS = {
 monthly: { label: 'Monthly', amount: 249, totalCount: 120, days: 31 },
 quarterly: { label: 'Quarterly', amount: 649, totalCount: 40, days: 93 },
 annual: { label: 'Annual', amount: 1999, totalCount: 10, days: 366 }
}

const rateBuckets = new Map()
function allowRate(bucketKey, limit, windowMs = 60000) {
 const now = Date.now()
 let list = rateBuckets.get(bucketKey)
 if (!list) {
  if (rateBuckets.size > 5000) rateBuckets.clear()
  list = []
  rateBuckets.set(bucketKey, list)
 }
 const cutoff = now - windowMs
 while (list.length && list[0] <= cutoff) list.shift()
 if (list.length >= limit) return false
 list.push(now)
 return true
}

function safeEqualText(a, b) {
 if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
 let diff = 0
 for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
 return diff === 0
}

async function hmacHex(secret, data) {
 const enc = new TextEncoder()
 const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
 const mac = await crypto.subtle.sign('HMAC', k, enc.encode(data))
 return Array.from(new Uint8Array(mac), b => b.toString(16).padStart(2, '0')).join('')
}

function parseCookies(header) {
 const out = {}
 for (const part of String(header || '').split(';')) {
  const idx = part.indexOf('=')
  if (idx < 1) continue
  const name = part.slice(0, idx).trim()
  const value = part.slice(idx + 1).trim()
  if (name) out[name] = value
 }
 return out
}

function billingConfig(env = {}) {
 const key = String(env.RAZORPAY_KEY_ID || '')
 const secret = String(env.RAZORPAY_KEY_SECRET || '')
 const liveRequested = env.BILLING_MODE === 'live'
 const isTest = key.startsWith('rzp_test_')
 const isLive = key.startsWith('rzp_live_') && liveRequested
 const mode = isLive ? 'live' : isTest ? 'test' : 'preview'
 const plans = {
  monthly: env.MONTHLY_PLAN || '',
  quarterly: env.QUARTERLY_PLAN || '',
  annual: env.ANNUAL_PLAN || ''
 }
 const plansReady = Boolean(plans.monthly && plans.quarterly && plans.annual)
 const configured = Boolean((isTest || isLive) && secret && plansReady)
 return {
  key,
  secret,
  mode,
  configured,
  webhookSecret: String(env.RAZORPAY_WEBHOOK_SECRET || ''),
  webhookConfigured: Boolean(env.RAZORPAY_WEBHOOK_SECRET),
  welcomeOfferId: String(env.WELCOME_OFFER_ID || ''),
  plans
 }
}

function isProActive(entitlement) {
 if (!entitlement) return false
 const status = entitlement.status || 'active'
 if (!['active', 'authenticated', 'pending_cancel'].includes(status)) return false
 return Number(entitlement.expiresAt) > Date.now()
}

function resolveEntitlementsStore(env = {}) {
 if (env.PRO_ENTITLEMENTS && typeof env.PRO_ENTITLEMENTS.get === 'function' && typeof env.PRO_ENTITLEMENTS.put === 'function') {
  return env.PRO_ENTITLEMENTS
 }
 const url = String(env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL || '').replace(/\/+$/, '')
 const token = String(env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN || '')
 if (!url || !token) return null
 return {
  async get(key, opts) {
   const r = await fetch(url + '/get/' + encodeURIComponent(key), {
    headers: { Authorization: 'Bearer ' + token }
   })
   if (!r.ok) return null
   const data = await r.json()
   if (data?.result == null) return null
   if (opts?.type === 'json') {
    return typeof data.result === 'string' ? JSON.parse(data.result) : data.result
   }
   return data.result
  },
  async put(key, value) {
   const body = typeof value === 'string' ? value : JSON.stringify(value)
   const r = await fetch(url + '/set/' + encodeURIComponent(key), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'text/plain;charset=utf-8' },
    body
   })
   if (!r.ok) throw new Error('Redis SET failed: ' + r.status)
  }
 }
}

async function readEntitlement(env, account) {
 const store = resolveEntitlementsStore(env)
 if (!/^[a-f0-9]{64}$/.test(account) || !store) return null
 try {
  return await store.get(account, { type: 'json' })
 } catch {
  return null
 }
}

async function writeEntitlement(env, key, value) {
 const store = resolveEntitlementsStore(env)
 if (!store) return false
 await store.put(key, JSON.stringify(value))
 return true
}

function parseQuote(body, symbol, now) {
 const result = body?.chart?.result?.[0]
 const meta = result?.meta
 if (meta?.symbol?.toUpperCase() !== symbol || meta.currency !== 'INR') return
 const bse = symbol.endsWith('.BO') || symbol === '^BSESN'
 if (!(bse ? ['BSE','BOM'] : ['NSI','NSE']).includes(meta.exchangeName)) return
 const prices = result.indicators?.quote?.[0]
 if (!Array.isArray(result.timestamp) || !prices) return
 const bars = []
 for (const [i,t] of result.timestamp.entries()) {
  const o = prices.open?.[i], c = prices.close?.[i]
  if (!Number.isSafeInteger(t) || t <= 0 || t > now + 30 || !positive(o) || !positive(c)) continue
  // Some responses append the last trade as an off-grid point. It is not a five-minute bar.
  if (t % 300 || sessionSecond(t) < 33300 || sessionSecond(t) >= 55800) continue
  if (bars.length && t <= bars.at(-1)[0]) return
  bars.push([t,o,c])
 }
 if (!bars.length) return
 const {regularMarketPrice:price, regularMarketTime:time} = meta
 const valid = positive(price) && Number.isSafeInteger(time) && time > 0 && time <= now + 30
 const last = bars.at(-1)[0]
 const sameDay = valid && Math.floor((time+19800)/86400) === Math.floor((last+19800)/86400)
 const aligned = sameDay && time >= last
 const complete = sessionSecond(bars[0][0]) === 33300 &&
  bars.every(([t],i)=>t===bars[0][0]+300*i)
 return {payload:{bars,price:aligned?price:null,time:aligned?time:null},last,aligned,complete}
}

async function quoteResponse(symbol, requestFeed) {
 if (!/^(\^(NSEI|NSEBANK|BSESN)|[A-Z0-9&-]{1,24}\.(NS|BO))$/.test(symbol||'')) {
  return Response.json([],{status:400})
 }
 let best
 for (const host of ['query1','query2']) {
  // Leave room for both attempts inside the dashboard's 15-second timeout.
  const controller = new AbortController()
  const timer = setTimeout(()=>controller.abort(),5500)
  try {
   const url='https://'+host+'.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(symbol)+'?interval=5m&range=1d'
   const r=await requestFeed(url,{signal:controller.signal,headers:{'User-Agent':'Mozilla/5.0'}})
   if (!r.ok) continue
   const result=parseQuote(await r.json(),symbol,Date.now()/1000)
   if (!result) continue
   // Never stitch together prices and bars from separate responses.
   if (!best || result.last>best.last || (result.last===best.last &&
     (result.aligned>best.aligned || (result.aligned===best.aligned && result.complete && !best.complete)))) best=result
   if (result.complete && result.aligned) break
  } catch {
   // Transport errors, malformed JSON and timeouts all allow a second attempt.
  } finally {
   clearTimeout(timer)
  }
 }
 return best ? Response.json(best.payload,{headers:{'Cache-Control':'private, max-age=10'}})
  : Response.json([],{status:503,headers:{'Cache-Control':'no-store'}})
}

async function longHistory(symbol,env,account){
 const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
 if(!/^[a-f0-9]{64}$/.test(account)||!resolveEntitlementsStore(env))return reply({locked:true},403)
 const entitlement=await readEntitlement(env,account)
 if(!isProActive(entitlement))return reply({locked:true},403)
 if(!/^(?:[A-Z0-9&-]{1,24}\.(?:NS|BO)|\^(?:NSEI|NSEBANK|BSESN))$/.test(symbol))return reply({},400)
 try{
  const url='https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(symbol)+'?period1=0&period2='+Math.floor(Date.now()/1000)+'&interval=1mo'
  const response=await fetch(url,{signal:AbortSignal.timeout(12000)})
  if(!response.ok)throw Error()
  const series=(await response.json()).chart.result[0]
  if(series.meta.symbol!==symbol||series.meta.currency!=='INR')throw Error()
  const adjusted=series.indicators.adjclose[0].adjclose
  const month=t=>new Date((t+19800)*1000).toISOString().slice(0,7)
  const current=month(Date.now()/1000)
  const rows=series.timestamp.map((t,i)=>[month(t),adjusted[i]]).filter(([m,p])=>m<current&&Number.isFinite(p)&&p>0)
  if(rows.length<13)return reply({message:'At least 13 completed monthly closes are needed.'})
  const [end,last]=rows.at(-1)
  const monthNumber=m=>Number(m.slice(0,4))*12+Number(m.slice(5))
  if(monthNumber(current)-monthNumber(end)!==1)return reply({message:'The latest completed month is missing.'})
  const previous=rows.find(([m])=>monthNumber(m)===monthNumber(end)-12)
  if(!previous)return reply({message:'The year-over-year comparison month is missing.'})
  const average=rows.reduce((sum,row)=>sum+row[1],0)/rows.length
  const change=(last/previous[1]-1)*100
  const view=last>average&&change>0?'Buy watch':last<average&&change<0?'Sell watch':'Hold / observe'
  return reply({heading:view.split(' ')[0],period:symbol+' · '+rows[0][0]+' through '+end,
   reasons:['Based on '+rows.length+' completed monthly adjusted closes.','Latest adjusted close ₹'+last.toFixed(2)+' versus a historical average of ₹'+average.toFixed(2)+'.','One-year change '+change.toFixed(2)+'%. The rule checks whether the one-year trend and price versus the historical average agree.']})
 }catch{return reply({message:'Historical prices are unavailable. Try again later.'},503)}
}

async function handleBilling(req, env, account, baseHeaders) {
 const json = (body, status = 200) => Response.json(body, { status, headers: baseHeaders })
 const cfg = billingConfig(env)
 if (req.method !== 'POST' || !cfg.configured) return json({ error: 'Billing is not configured.' }, 503)
 if (account === 'guest') return json({ error: 'Sign in with Google to manage Pro.' }, 401)
 if (!allowRate('billing:' + account, 20, 60000)) return json({ error: 'Too many requests. Try again shortly.' }, 429)

 let payload = {}
 try { payload = await req.json() } catch { return json({ error: 'Invalid JSON body.' }, 400) }
 const { plan, action, razorpay_payment_id: paymentId, razorpay_subscription_id: subscriptionId, razorpay_signature: sig } = payload || {}
 const authHeader = 'Basic ' + btoa(cfg.key + ':' + cfg.secret)

 // 1. Payment signature verification
 if (paymentId && subscriptionId && typeof sig === 'string') {
  const expected = await hmacHex(cfg.secret, paymentId + '|' + subscriptionId)
  if (!safeEqualText(sig.toLowerCase(), expected.toLowerCase())) {
   return json({ error: 'Invalid payment signature.' }, 403)
  }
  const existing = await readEntitlement(env, account)
  let pending = null
  const store = resolveEntitlementsStore(env)
  if (store) {
   try { pending = await store.get('sub:' + subscriptionId, { type: 'json' }) } catch {}
  }
  if (pending?.account && pending.account !== account) {
   return json({ error: 'Subscription does not match this account.' }, 403)
  }
  const activePlan = pending?.plan && PLANS[pending.plan] ? pending.plan : (existing?.plan && PLANS[existing.plan] ? existing.plan : 'monthly')
  const expiresAt = Date.now() + PLANS[activePlan].days * 86400000
  const nextEntitlement = {
   plan: activePlan,
   status: 'active',
   expiresAt,
   subscriptionId,
   paymentId,
   welcomeOfferUsed: Boolean(existing?.welcomeOfferUsed || pending?.welcome),
   mode: cfg.mode,
   updatedAt: Date.now()
  }
  if (/^[a-f0-9]{64}$/.test(account) && resolveEntitlementsStore(env)) {
   await writeEntitlement(env, account, nextEntitlement)
  }
  return json({ verified: true, proActive: true, plan: activePlan, status: 'active', expiresAt, mode: cfg.mode })
 }

 // 2. Cancel subscription at cycle end
 if (action === 'cancel') {
  if (!/^[a-f0-9]{64}$/.test(account)) return json({ error: 'Sign in required.' }, 401)
  const existing = await readEntitlement(env, account)
  if (!existing?.subscriptionId) return json({ error: 'No active subscription found.' }, 404)
  try {
   const r = await fetch('https://api.razorpay.com/v1/subscriptions/' + encodeURIComponent(existing.subscriptionId) + '/cancel', {
    method: 'POST',
    headers: { Authorization: authHeader, 'Content-Type': 'application/json' },
    body: JSON.stringify({ cancel_at_cycle_end: 1 }),
    signal: AbortSignal.timeout(10000)
   })
   if (!r.ok) return json({ error: 'Could not cancel subscription with Razorpay.' }, 502)
   const updated = { ...existing, status: 'pending_cancel', updatedAt: Date.now() }
   await writeEntitlement(env, account, updated)
   return json({ cancelled: true, status: 'pending_cancel', expiresAt: updated.expiresAt })
  } catch {
   return json({ error: 'Cancellation request failed. Try again.' }, 502)
  }
 }

 // 3. Create subscription
 const planMeta = PLANS[plan]
 const plan_id = cfg.plans[plan]
 if (!planMeta || !plan_id) return json({ error: 'Invalid plan selected.' }, 400)
 const existing = await readEntitlement(env, account)
 const requestedWelcome = payload?.welcome === true
 const welcome = requestedWelcome && !existing?.welcomeOfferUsed
 if (welcome && !cfg.welcomeOfferId) return json({ error: 'Welcome offer is not configured.' }, 503)

 try {
  const body = {
   plan_id,
   total_count: planMeta.totalCount,
   notes: { ob_account: account, ob_plan: plan, ob_welcome: welcome ? '1' : '0' }
  }
  if (welcome) body.offer_id = cfg.welcomeOfferId
  const r = await fetch('https://api.razorpay.com/v1/subscriptions', {
   method: 'POST',
   headers: { Authorization: authHeader, 'Content-Type': 'application/json' },
   body: JSON.stringify(body),
   signal: AbortSignal.timeout(10000)
  })
  if (!r.ok) return json({ error: 'Payment provider could not create subscription.' }, 502)
  const created = await r.json()
  if (/^[a-f0-9]{64}$/.test(account) && created?.id && resolveEntitlementsStore(env)) {
   await writeEntitlement(env, 'sub:' + created.id, { account, plan, welcome, createdAt: Date.now() })
  }
  return json({ key: cfg.key, id: created.id, plan, mode: cfg.mode, welcomeApplied: welcome })
 } catch {
  return json({ error: 'Payment provider unreachable. Try again.' }, 502)
 }
}

async function handleWebhook(req, env, baseHeaders) {
 const json = (body, status = 200) => Response.json(body, { status, headers: baseHeaders })
 const cfg = billingConfig(env)
 if (req.method !== 'POST' || !cfg.webhookConfigured) return json({ error: 'Webhook is not configured.' }, 503)
 const sig = req.headers.get('x-razorpay-signature') || ''
 const raw = await req.text()
 const expected = await hmacHex(cfg.webhookSecret, raw)
 if (!sig || !safeEqualText(sig.toLowerCase(), expected.toLowerCase())) {
  return json({ error: 'Invalid webhook signature.' }, 403)
 }
 let evt
 try { evt = JSON.parse(raw) } catch { return json({ error: 'Invalid webhook payload.' }, 400) }
 const type = String(evt?.event || '')
 const entity = evt?.payload?.subscription?.entity
 const subId = entity?.id
 if (!subId) return json({ ok: true, ignored: true })

 let account = entity?.notes?.ob_account || ''
 let plan = entity?.notes?.ob_plan || 'monthly'
 let welcome = entity?.notes?.ob_welcome === '1'
 const store = resolveEntitlementsStore(env)
 if ((!account || !/^[a-f0-9]{64}$/.test(account)) && store) {
  try {
   const mapped = await store.get('sub:' + subId, { type: 'json' })
   if (mapped?.account) { account = mapped.account; plan = mapped.plan || plan; welcome = Boolean(mapped.welcome) }
  } catch {}
 }
 if (!/^[a-f0-9]{64}$/.test(account) || !store) return json({ ok: true, unmapped: true })

 const existing = await readEntitlement(env, account)
 const activePlan = PLANS[plan] ? plan : (existing?.plan && PLANS[existing.plan] ? existing.plan : 'monthly')
 const periodEndMs = Number(entity?.current_end) > 0 ? Number(entity.current_end) * 1000 : Date.now() + PLANS[activePlan].days * 86400000

 if (type === 'subscription.activated' || type === 'subscription.charged') {
  await writeEntitlement(env, account, {
   ...(existing || {}),
   plan: activePlan,
   status: 'active',
   expiresAt: periodEndMs,
   subscriptionId: subId,
   welcomeOfferUsed: Boolean(existing?.welcomeOfferUsed || welcome),
   mode: cfg.mode,
   updatedAt: Date.now()
  })
 } else if (type === 'subscription.cancelled') {
  await writeEntitlement(env, account, {
   ...(existing || {}),
   plan: activePlan,
   status: Number(entity?.current_end) * 1000 > Date.now() ? 'pending_cancel' : 'cancelled',
   expiresAt: Number(entity?.current_end) > 0 ? Number(entity.current_end) * 1000 : (existing?.expiresAt || 0),
   subscriptionId: subId,
   updatedAt: Date.now()
  })
 } else if (['subscription.halted', 'subscription.expired', 'subscription.completed'].includes(type)) {
  await writeEntitlement(env, account, {
   ...(existing || {}),
   plan: activePlan,
   status: type.split('.')[1],
   expiresAt: 0,
   subscriptionId: subId,
   updatedAt: Date.now()
  })
 }
 return json({ ok: true, event: type })
}

export default {async fetch(req,env={}){
 if(typeof process!=='undefined'&&process.env)env={...process.env,...env}
 const url=new URL(req.url),path=url.pathname
 const isHttps=url.protocol==='https:'
 const {GOOGLE_CLIENT_ID:id,GOOGLE_CLIENT_SECRET:secret,SESSION_SECRET:key}=env
 const configured=!!(id&&secret&&key?.length>=32)
 const cookies=parseCookies(req.headers.get('Cookie'))
 const headers={
  'Cache-Control':'private, no-store',
  'Referrer-Policy':'no-referrer',
  'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
 }
 if(isHttps)headers['Strict-Transport-Security']='max-age=31536000; includeSubDomains'
 const cookie=(name,value,seconds)=>(isHttps?'__Host-ob-':'ob-')+name+'='+value+'; Path=/;'+(isHttps?' Secure;':'')+' HttpOnly; SameSite=Lax; Max-Age='+seconds
 const flowCookieName=(isHttps?'__Host-ob-':'ob-')+'flow'
 const sessionCookieName=(isHttps?'__Host-ob-':'ob-')+'session'
 const redirect=(location,...values)=>{
  const h=new Headers({...headers,Location:location})
  for(const v of values)h.append('Set-Cookie',v)
  return new Response(null,{status:303,headers:h})
 }
 const fail=(reason='failed')=>redirect('/?login='+reason,cookie('flow','',0))
 const callback=url.origin+'/auth/callback'
 const sign=data=>hmacHex(key,data)
 const clear=cookie('session','',0)
 const bill=billingConfig(env)

 if(path==='/favicon.ico')return new Response(null,{status:204,headers:{'Cache-Control':'public, max-age=86400'}})
 if(path==='/robots.txt')return new Response('User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /auth/\n',{headers:{'Content-Type':'text/plain;charset=utf-8','Cache-Control':'public, max-age=3600'}})
 if(path==='/api/health'){
  return Response.json({
   status:'ok',
   authConfigured:configured,
   billingConfigured:bill.configured,
   billingMode:bill.mode,
   webhookConfigured:bill.webhookConfigured,
   entitlementsConfigured:Boolean(resolveEntitlementsStore(env))
  },{headers})
 }
 if(path==='/auth/logout'){
  const origin=req.headers.get('Origin')
  const sameSite=req.headers.get('sec-fetch-site')==='same-origin'
  const host=req.headers.get('x-forwarded-host')||req.headers.get('host')||url.host
  const validOrigin=origin===url.origin||origin===`${url.protocol}//${host}`||origin===`https://${host}`
  if(req.method!=='POST'||(!validOrigin&&!(sameSite&&(!origin||origin==='null'))))return new Response(null,{status:403,headers})
  return redirect('/',clear,cookie('flow','',0),cookie('email','',0))
 }
 if(path.startsWith('/auth/')&&!configured)return new Response('Google sign-in needs configuration.',{status:503,headers})
 if(path==='/auth/google'){
  const clientIp=req.headers.get('cf-connecting-ip')||req.headers.get('x-forwarded-for')||'local'
  if(!allowRate('auth:'+clientIp,30,60000))return new Response('Too many sign-in attempts.',{status:429,headers})
  const state=crypto.randomUUID(),verifier=crypto.randomUUID()+crypto.randomUUID()
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))
  const challenge=btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
  const query=new URLSearchParams({client_id:id,redirect_uri:callback,response_type:'code',scope:'openid email',prompt:'select_account',state,code_challenge:challenge,code_challenge_method:'S256'})
  return redirect('https://accounts.google.com/o/oauth2/v2/auth?'+query,cookie('flow',state+'.'+verifier,600))
 }
 if(path==='/auth/callback'){
  if(url.searchParams.get('error')==='access_denied')return fail('cancelled')
  const [state,verifier]=(cookies[flowCookieName]||'').split('.')
  const code=url.searchParams.get('code')
  const gotState=url.searchParams.get('state')||''
  if(!code||!state||!verifier||!safeEqualText(gotState,state))return fail('failed')
  try{
   const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',body:new URLSearchParams({client_id:id,client_secret:secret,code,code_verifier:verifier,redirect_uri:callback,grant_type:'authorization_code'})})
   if(!r.ok)return fail('failed')
   const token=(await r.json()).access_token
   if(!token)return fail('failed')
   const info=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{redirect:'error',headers:{Authorization:'Bearer '+token}})
   if(!info.ok)return fail('failed')
   const {sub,email}=await info.json()
   if(!sub||typeof sub!=='string')return fail('failed')
   const accountId=await sign('google:'+sub)
   const data=accountId+'.'+(Date.now()+28800000)
   const cookiesOut=[cookie('session',data+'.'+await sign(data),28800),cookie('flow','',0)]
   if(typeof email==='string'&&email.includes('@')){
    const cleanEmail=email.slice(0,254)
    cookiesOut.push(cookie('email',encodeURIComponent(cleanEmail),28800))
    const store=resolveEntitlementsStore(env)
    if(store){try{await store.put('email:'+accountId,JSON.stringify({email:cleanEmail,updatedAt:Date.now()}))}catch{}}
   }
   return redirect('/?welcome=1',...cookiesOut)
  }catch{return fail('failed')}
 }
 let expiry=0,account=configured?'guest':'preview'
 if(configured){
  const [uid,exp,signature]=(cookies[sessionCookieName]||'').split('.')
  if(/^[0-9a-f]{64}$/.test(uid)&&Number(exp)>Date.now()&&safeEqualText(signature||'',await sign(uid+'.'+exp))){account=uid;expiry=Number(exp)}
 }else if(id||secret||key)return new Response('Sign-in settings incomplete.',{status:503,headers})
 if(path==='/api/me'){
  const entitlement=await readEntitlement(env,account)
  const proActive=isProActive(entitlement)
  let userEmail=(/^[0-9a-f]{64}$/.test(account)&&cookies[(isHttps?'__Host-ob-':'ob-')+'email'])?decodeURIComponent(cookies[(isHttps?'__Host-ob-':'ob-')+'email']):null
  if(!userEmail&&/^[0-9a-f]{64}$/.test(account)){
   const store=resolveEntitlementsStore(env)
   if(store){try{const rec=await store.get('email:'+account,{type:'json'});if(rec?.email)userEmail=rec.email}catch{}}
  }
  return Response.json({
   account,
   email:userEmail,
   signedIn:/^[0-9a-f]{64}$/.test(account),
   preview:account==='preview',
   proActive,
   plan:proActive?(entitlement.plan||'monthly'):null,
   status:entitlement?.status||(proActive?'active':'free'),
   expiresAt:proActive?Number(entitlement.expiresAt):0,
   welcomeOfferEligible:!entitlement?.welcomeOfferUsed,
   authConfigured:configured,
   billingConfigured:bill.configured,
   billingMode:bill.mode
  },{headers})
 }
 if(path==='/api/sync'){
  if(!/^[0-9a-f]{64}$/.test(account))return Response.json({error:'Sign in required.'},{status:401,headers})
  const store=resolveEntitlementsStore(env)
  if(!store)return Response.json({error:'Cloud sync store not configured.'},{status:503,headers})
  const syncKey='sync:'+account
  if(req.method==='GET'){
   try{
    const rec=await store.get(syncKey,{type:'json'})
    return Response.json({data:rec?.data||null,updatedAt:Number(rec?.updatedAt)||0},{headers})
   }catch{return Response.json({data:null,updatedAt:0},{headers})}
  }
  if(req.method==='POST'){
   const text=await req.text()
   if(text.length>500000)return Response.json({error:'Payload too large.'},{status:413,headers})
   let body
   try{body=JSON.parse(text)}catch{return Response.json({error:'Invalid JSON.'},{status:400,headers})}
   if(!body||typeof body.data!=='object'||!body.data)return Response.json({error:'Missing data.'},{status:400,headers})
   const updatedAt=Date.now()
   await store.put(syncKey,JSON.stringify({data:body.data,updatedAt}))
   return Response.json({ok:true,updatedAt},{headers})
  }
  return new Response(null,{status:405,headers})
 }
 if(path==='/api/long-verdict')return longHistory(url.searchParams.get('s'),env,account)
 if(path==='/api/billing/webhook')return handleWebhook(req,env,headers)
 if(path==='/api/billing')return handleBilling(req,env,account,headers)
 if(path==='/quotes'||path==='/api/quotes')return account==='guest'?new Response(null,{status:401,headers}):quoteResponse(url.searchParams.get('s'),fetch)
 let htmlBody=typeof page==='string'?page:''
 if(!htmlBody){
  try{
   const fsMod=await import('node:fs')
   const urlMod=await import('node:url')
   const candidates=[
    urlMod.fileURLToPath(new URL('./index.html',import.meta.url)),
    urlMod.fileURLToPath(new URL('./public/index.html',import.meta.url))
   ]
   for(const file of candidates){
    if(fsMod.existsSync(file)){htmlBody=fsMod.readFileSync(file,'utf8');break}
   }
  }catch{
   htmlBody=''
  }
 }
 return new Response(htmlBody.replace('data-expiry="0"','data-expiry="'+expiry+'"').replace('data-account="preview"','data-account="'+account+'"'),{headers:{...headers,'content-type':'text/html;charset=utf-8'}})
}}
