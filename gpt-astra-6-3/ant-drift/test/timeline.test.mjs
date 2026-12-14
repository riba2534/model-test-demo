import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera } from 'three'
import { chapters, floorY, FRAMES, FPS, DURATION } from '../src/film.ts'
import { shots, travel, direct } from '../src/director.ts'
test('all frames have a continuous path, finite camera and stable chapter index',()=>{
  const c = new PerspectiveCamera(31,1920/1012,.025,450)
  let last=-1
  const visited = new Set()
  for (let i=0;i<FRAMES;i++) {
    const f=direct(i/FPS,c)
    assert.ok(f.x>=last && f.progress>=0 && f.progress<=1)
    last=f.x
    assert.ok(f.focus>.2 && c.matrixWorld.elements.every(Number.isFinite))
    assert.ok(c.position.y>floorY(c.position.x,c.position.z))
    assert.ok(f.speed>=-1e-6 && f.speed<=.71)
    visited.add(f.shot)
  }
  assert.equal(visited.size,shots.length)
  assert.equal(travel(335),travel(DURATION))
  for (const [i,[t]] of chapters.entries())assert.equal(direct(t,c).chapter,i)
})
test('scrubbing from any cut reconstructs the camera exactly',()=>{
 const c=new PerspectiveCamera()
 for(const [t] of shots){
   direct(t,c);const ref=c.matrixWorld.clone()
   direct(251.4,c);direct(t,c)
   assert.ok(c.matrixWorld.equals(ref))
 }
})
