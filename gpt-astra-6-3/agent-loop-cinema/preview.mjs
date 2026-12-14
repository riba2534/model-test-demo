import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {Readable} from 'node:stream'
import worker from './dist/worker.mjs'
const folder=process.env.OUT||path.join(os.homedir(),'Downloads/Agent-Loop-Cinema')
const FILM={get(key,{range}){
  const file=path.join(folder,path.basename(key))
  const slicer=range?{start:range.offset,end:range.offset+range.length-1}:{}
  return {body:Readable.toWeb(fs.createReadStream(file,slicer))}
}}
const server=http.createServer(async(req,res)=>{
  const r=await worker.fetch(new Request('http://localhost'+req.url,{headers:req.headers,method:req.method}),{FILM})
  res.writeHead(r.status,Object.fromEntries(r.headers))
  if(!r.body)return res.end()
  const body=Readable.fromWeb(r.body)
  res.on('close',()=>body.destroy())
  body.on('error',()=>res.destroy())
  body.pipe(res)
})
server.listen(0,'127.0.0.1',()=>console.log(process.pid,'http://127.0.0.1:'+server.address().port))
