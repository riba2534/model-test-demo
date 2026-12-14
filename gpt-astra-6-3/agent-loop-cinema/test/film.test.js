import {test} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {parseRange,serve} from '../worker.js'
import {shots} from '../film/story.js'

const {beats,total}=JSON.parse(fs.readFileSync('web/data/timeline.json'))
test('All film shots and captions agree with the voice track',()=>{
  assert.deepEqual(beats.map(b=>b.id),shots.map(([id])=>id))
  let pos=0
  for(const b of beats){
    assert.ok(Math.abs(b.start-pos)<.003)
    const lines=b.subs||[]
    assert.equal(lines.map(l=>l[2]).join('').replaceAll(' ',''),b.text.replaceAll(' ',''))
    for(const [start,end,s] of lines){
      assert.ok(start>=b.start&&start<end&&end<=b.start+b.dur)
      assert.ok(s.length<=22)
    }
    for(const [word] of b.terms)assert.ok(b.text.includes(word))
    pos=b.start+b.dur
  }
  assert.ok(Math.abs(pos-total)<.001)
})
test('Byte ranges, open ended ranges and suffixes',()=>{
  for(const [input,offset,length] of [['bytes=0-1',0,2],['bytes=3-',3,7],['bytes=-2',8,2],['bytes=9-30',9,1],['bytes=-90',0,10]]){
    assert.deepEqual(parseRange(input,10),{offset,length})
  }
  for(const invalid of ['bytes=-0','bytes=-','bytes=4-3','bytes=10-','bytes=0-2,4-6','bad'])assert.equal(parseRange(invalid,10),false)
})
const service=serve({pages:{'/':['text/html',btoa('preview')]},videos:{'/a.mp4':{key:'clip',bytes:10,sha:'sha'}},revision:'rev'})
const env={FILM:{get(key,{range}){
  assert.equal(key,'clip')
  const video='0123456789'
  return {body:range?video.slice(range.offset,range.offset+range.length):video}
}}}
const request=(url,method='GET',headers={})=>service.fetch(new Request('https://example.org'+url,{method,headers}),env)
test('Only allowlisted public assets are readable',async()=>{
  const homepage=await request('/')
  assert.match(homepage.headers.get('cache-control'),/no-transform/)
  assert.equal(await homepage.text(),'preview')
  for(const path of ['/more.mp4','/img/clip','/worker.js','/assets/tts','/.git/config','/constructor'])assert.equal((await request(path)).status,404)
  assert.equal((await request('/a.mp4','POST')).status,405)
})
test('Seeking, metadata and validators',async()=>{
  const r=await request('/a.mp4','GET',{Range:'bytes=2-4'})
  assert.equal(r.status,206)
  assert.equal(r.headers.get('Content-Range'),'bytes 2-4/10')
  assert.equal(await r.text(),'234')
  const head=await request('/a.mp4','HEAD')
  assert.equal(head.headers.get('Content-Length'),'10')
  assert.equal(head.body,null)
  assert.equal((await request('/a.mp4','GET',{Range:'bytes=14-'})).status,416)
  assert.equal((await request('/a.mp4','GET',{'If-None-Match':'"sha"'})).status,304)
  const old=await request('/a.mp4','GET',{'If-Range':'"old"',Range:'bytes=2-4'})
  assert.equal(old.status,200)
  assert.equal(await old.text(),'0123456789')
})
