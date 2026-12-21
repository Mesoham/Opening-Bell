import fs from 'node:fs'
fs.writeFileSync('dist/server/index.js',fs.readFileSync('server.mjs','utf8')+'\nconst page='+JSON.stringify(fs.readFileSync('index.html','utf8')))
fs.mkdirSync('public',{recursive:true})
fs.copyFileSync('index.html','public/index.html')
