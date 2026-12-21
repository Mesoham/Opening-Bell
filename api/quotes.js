import worker from '../dist/server/index.js'
export default async function(req,res){
 const result=await worker.fetch(new Request('https://localhost/quotes?s='+encodeURIComponent(req.query.s)))
 res.status(result.status).json(await result.json())
}
