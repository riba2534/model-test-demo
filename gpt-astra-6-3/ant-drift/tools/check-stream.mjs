import { readFileSync,statSync } from 'node:fs'
import assert from 'node:assert/strict'
const path='public/stream/'
const playlist=readFileSync(path+'film.m3u8','utf-8')
const shots=playlist.split('\n').filter(s=>s.endsWith('.m4s'))
assert.equal(shots.length,89,'Prepare the HLS rendition with tools/stream.sh')
assert.ok(playlist.includes('#EXT-X-ENDLIST'))
for(const name of ['init.mp4', ...shots]){
  const {size}=statSync(path+name)
  assert.ok(size>1024&&size<25*1024*1024,'Unexpected segment size '+name)
}
