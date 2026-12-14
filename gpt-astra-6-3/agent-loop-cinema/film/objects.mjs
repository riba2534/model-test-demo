import fs from 'node:fs'
import {createHash} from 'node:crypto'
import path from 'node:path'
import os from 'node:os'
const dir=process.env.OUT||path.join(os.homedir(),'Downloads/Agent-Loop-Cinema')
const objects={}
for(const key of ['720p','1080p','4K']){
  const file='Agent-Loop-'+key+'.mp4',input=path.join(dir,file)
  const hash=createHash('sha256')
  for await (const data of fs.createReadStream(input))hash.update(data)
  const sha=hash.digest('hex')
  objects[file]={key:'agent-loop-cinema/'+sha.slice(0,18)+'/'+file,sha,bytes:fs.statSync(input).size}
}
fs.writeFileSync('build/objects.json',JSON.stringify(objects,null,2))
