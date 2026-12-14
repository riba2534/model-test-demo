import {readFileSync,readdirSync,statSync} from 'node:fs'
import assert from 'node:assert/strict'
const list=readdirSync('dist',{recursive:true}).filter(n=>statSync('dist/'+n).isFile())
for(const path of list){
 assert.match(path,/^(?:index\.html|_headers|(?:ueg|orbit)\.svg|manrope(?:-OFL\.txt|\.woff2)|assets\/(?:index|engine)-[\w-]+\.(?:css|js))$/,'Unapproved asset: '+path)
 if(!path.endsWith('woff2')){
  const text=readFileSync('dist/'+path,'utf8')
  assert.doesNotMatch(text,/\.(?:mp4|m4s|m3u8|webm|webp|wav|mp3|aac)\b|data:(?:video|audio)\/|<video\b|<audio\b|\/stream\/|bilibili\.com/i)
 }
}
assert.match(readFileSync('dist/_headers','utf8'),/media-src 'none'/)
const bytes=list.reduce((n,p)=>n+statSync('dist/'+p).size,0)
console.log('Checked '+list.length+' files, '+bytes+' bytes. No video, audio or still image plates.')
