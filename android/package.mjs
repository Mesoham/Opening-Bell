import fs from 'node:fs'
const worker=fs.readFileSync('server.mjs','utf8').split('export default')[0]
const request=`
async function localQuote(symbol){
 return quoteResponse(symbol,(url,opts)=>{
  const host=new URL(url).hostname.split('.')[0]
  return fetch('/'+host+'?s='+encodeURIComponent(symbol),{signal:opts.signal})
 })
}
`
const html=fs.readFileSync('index.html','utf8')
 .replace('https://api.upstox.com/v2/portfolio/long-term-holdings','/upstox')
 .replace('https://api.dhan.co/v2/holdings','/holdings')
 .replace('<script>','<script>'+worker+request)
 .replace("fetch('/quotes?s='+encodeURIComponent(s),{signal:AbortSignal.timeout(15000)})","localQuote(s)")
 .replace('const link=document.createElement(\'a\')','if(window.BellFiles){window.BellFiles.exportCsv(session);return} const link=document.createElement(\'a\')')
 .replace('<head>',`<head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self' wss://streamer.finance.yahoo.com wss://api-feed.dhan.co; img-src data:; base-uri 'none'; form-action 'none'">`)
if(!html.includes('await localQuote(s)')||!html.includes('BellFiles.exportCsv'))throw Error('Android integration failed')
new Function(html.split('<script>')[1].split('</script>')[0])
fs.writeFileSync(process.argv[2],html)
