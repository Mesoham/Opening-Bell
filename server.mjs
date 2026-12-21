const positive = n => Number.isFinite(n) && n > 0
const sessionSecond = t => (t + 19800) % 86400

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
 if(!/^[a-f0-9]{64}$/.test(account)||!env.PRO_ENTITLEMENTS)return reply({locked:true},403)
 const entitlement=await env.PRO_ENTITLEMENTS.get(account,{type:'json'})
 if(!(Number(entitlement?.expiresAt)>Date.now()))return reply({locked:true},403)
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

export default {async fetch(req,env={}){
 const url=new URL(req.url),path=url.pathname
 const {GOOGLE_CLIENT_ID:id,GOOGLE_CLIENT_SECRET:secret,SESSION_SECRET:key}=env
 const configured=!!(id&&secret&&key?.length>=32)
 const cookies=Object.fromEntries((req.headers.get('Cookie')||'').split(';').map(v=>v.trim().split('=')))
 const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}
 const cookie=(name,value,seconds)=>'__Host-ob-'+name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+seconds
 const redirect=(location,...values)=>{
  const h=new Headers({...headers,Location:location})
  for(const v of values)h.append('Set-Cookie',v)
  return new Response(null,{status:303,headers:h})
 }
 const fail=()=>redirect('/?login=failed',cookie('flow','',0))
 const callback=url.origin+'/auth/callback'
 const sign=async data=>{
  const enc=new TextEncoder()
  const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  const mac=await crypto.subtle.sign('HMAC',k,enc.encode(data))
  return Array.from(new Uint8Array(mac),b=>b.toString(16).padStart(2,'0')).join('')
 }
 const clear=cookie('session','',0)
 if(path==='/auth/logout'){
  if(req.method!=='POST'||req.headers.get('Origin')!==url.origin)return new Response(null,{status:403})
  return redirect('/',clear,cookie('flow','',0))
 }
 if(path.startsWith('/auth/')&&!configured)return new Response('Google sign-in needs configuration.',{status:503,headers})
 if(path==='/auth/google'){
  const state=crypto.randomUUID(),verifier=crypto.randomUUID()+crypto.randomUUID()
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))
  const challenge=btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
  const query=new URLSearchParams({client_id:id,redirect_uri:callback,response_type:'code',scope:'openid',prompt:'select_account',state,code_challenge:challenge,code_challenge_method:'S256'})
  return redirect('https://accounts.google.com/o/oauth2/v2/auth?'+query,cookie('flow',state+'.'+verifier,600))
 }
 if(path==='/auth/callback'){
  const [state,verifier]=(cookies['__Host-ob-flow']||'').split('.')
  const code=url.searchParams.get('code')
  if(!code||!state||!verifier||url.searchParams.get('state')!==state)return fail()
  try{
   const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',body:new URLSearchParams({client_id:id,client_secret:secret,code,code_verifier:verifier,redirect_uri:callback,grant_type:'authorization_code'})})
   if(!r.ok)return fail()
   const token=(await r.json()).access_token
   if(!token)return fail()
   const info=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{redirect:'error',headers:{Authorization:'Bearer '+token}})
   if(!info.ok)return fail()
   const {sub}=await info.json()
   if(!sub||typeof sub!=='string')return fail()
   const data=await sign('google:'+sub)+'.'+(Date.now()+28800000)
   return redirect('/?welcome=1',cookie('session',data+'.'+await sign(data),28800),cookie('flow','',0))
  }catch{return fail()}
 }
 let expiry=0,account=configured?'guest':'preview'
 if(configured){
  const [uid,exp,signature]=(cookies['__Host-ob-session']||'').split('.')
  if(/^[0-9a-f]{64}$/.test(uid)&&Number(exp)>Date.now()&&signature===await sign(uid+'.'+exp)){account=uid;expiry=Number(exp)}
 }else if(id||secret||key)return new Response('Sign-in settings incomplete.',{status:503,headers})
 if(path==='/api/long-verdict')return longHistory(url.searchParams.get('s'),env,account)
 if(path==='/api/billing')return new Response(null,{status:503})
 if(path==='/quotes')return account==='guest'?new Response(null,{status:401,headers}):quoteResponse(url.searchParams.get('s'),fetch)
 return new Response(page.replace('data-expiry="0"','data-expiry="'+expiry+'"').replace('data-account="preview"','data-account="'+account+'"'),{headers:{...headers,'content-type':'text/html;charset=utf-8'}})
}}
