import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {execFileSync} from 'node:child_process'
const read=path=>fs.readFileSync(path,'utf8')
const revision=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
const dir=process.env.OUT||path.join(os.homedir(),'Downloads/Agent-Loop-Cinema')
const objects=JSON.parse(read('build/objects.json'))
const videos=Object.fromEntries(Object.entries(objects).map(([name,info])=>['/'+name,info]))
const downloads=['4K','1080p','720p'].map(k=>{
  const url='/Agent-Loop-'+k+'.mp4'
  return {url,name:k+' 影片',details:'MP4 · '+Math.round(videos[url].bytes/1e6)+' MB'}
})
downloads.push({name:'中文字幕',url:'/Agent-Loop.srt',details:'SRT · 45 句'})
const {beats,total}=JSON.parse(read('web/data/timeline.json'))
const chapters=[['cover','用户发出指令'],['package','打包上下文'],['token','模型如何推理'],['call','工具调用'],['fail','修复与验证'],['outro','两层循环']].map(([id,label])=>({start:beats.find(b=>b.id===id).start,label}))
const data={chapters,subtitles:beats.flatMap(b=>b.subs||[]),downloads,duration:total}
const js='export const {chapters,subtitles,downloads,duration}='+JSON.stringify(data)
const pages={}
function add(path,mime,bytes){pages[path]=[mime,Buffer.from(bytes).toString('base64')]}
for(const file of ['index.html','style.css','player.js','icon.svg']){
  const type={html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml'}[file.split('.')[1]]
  add(file==='index.html'?'/':'/'+file,type+'; charset=utf-8',read('site/'+file))
}
add('/data.js','text/javascript; charset=utf-8',js)
add('/Agent-Loop.srt','application/x-subrip; charset=utf-8',read(path.join(dir,'Agent-Loop.srt')))
for(const shot of ['poster','0','1','2','3','4','5'])add('/'+shot+'.webp','image/webp',fs.readFileSync('build/stills/'+shot+'.webp'))
add('/share.jpg','image/jpeg',fs.readFileSync('build/stills/share.jpg'))
fs.mkdirSync('dist',{recursive:true})
const code=read('worker.js')+'\nexport default serve('+JSON.stringify({pages,videos,revision})+')\n'
fs.writeFileSync('dist/worker.mjs',code)
console.log({revision,files:Object.keys(pages).length,videos:Object.keys(videos).length,bundleBytes:Buffer.byteLength(code)})
