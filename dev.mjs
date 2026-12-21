import http from 'node:http'
import worker from './dist/server/index.js'
http.createServer(async(req,res)=>{
 const r=await worker.fetch(new Request('http://localhost'+req.url))
 res.writeHead(r.status,Object.fromEntries(r.headers))
 res.end(Buffer.from(await r.arrayBuffer()))
}).listen(Number(process.argv.includes('--port')?process.argv[process.argv.indexOf('--port')+1]:process.env.PORT||3000),'127.0.0.1')
