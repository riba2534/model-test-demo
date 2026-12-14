import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import puppeteer from 'puppeteer-core'
import {fileURLToPath} from 'node:url'
const base=fileURLToPath(new URL('../',import.meta.url))
const out=path.join(base,'build')
fs.mkdirSync(out,{recursive:true})
const type={'.js':'text/javascript','.html':'text/html','.json':'application/json','.woff2':'font/woff2'}
const raw=path.join(out,(process.env.NAME||'master')+'.h264')
const args=process.argv.slice(2),encode=args[0]==='encode'
if(encode)fs.writeFileSync(raw,'')
const server=http.createServer(async(req,res)=>{
  if(encode&&req.url==='/frames'&&req.method==='POST'){
    const arr=[]
    for await (const data of req)arr.push(data)
    fs.appendFileSync(raw,Buffer.concat(arr));res.end();return
  }
  let f=path.join(base,new URL(req.url,'http://local').pathname)
  if(!f.startsWith(base)||!type[path.extname(f)]){res.writeHead(404);res.end();return}
  if(!fs.existsSync(f)){res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Type':type[path.extname(f)]})
  fs.createReadStream(f).pipe(res)
})
await new Promise(done=>server.listen(0,'127.0.0.1',done))
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',protocolTimeout:3600000,headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=metal','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-dev-shm-usage']})
try{
  const page=await browser.newPage()
  page.on('pageerror',e=>console.log(e.stack))
  page.on('console',m=>{if(m.type()!=='debug'&&!m.text().includes('404'))console.log(m.text())})
  const w=Number(process.env.W||(encode?3840:1280))
  await page.goto('http://127.0.0.1:'+server.address().port+'/film/stage.html?w='+w)
  await page.waitForFunction(()=>window.ok,{timeout:18000})
  if(encode){
    const from=Number(args[1]||0),to=Number(args[2]||Math.ceil((await page.evaluate(()=>timeline.total))*60))
    console.log('Encoded frames, seconds',await page.evaluate(opts=>window.exportFilm(opts),{from,to}))
  }else{
    for(const arg of args.length?args:['cover']){
      const [id,p=.5,mode='film',name=id]=arg.split(':')
      const buf=await page.evaluate(([id,p,mode])=>window.still(id,Number(p),mode),[id,p,mode])
      fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(buf,'base64'))
    }
  }
}finally{await browser.close();server.close()}
