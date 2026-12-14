import {test} from 'node:test'
import assert from 'node:assert/strict'
import {initial,readProgress,missions,records,pulse,resolve,distance,trace,solved,circuit,turn} from '../src/game/mission.ts'
import {paths} from '../src/game/navigation.ts'
import {shaft} from '../src/game/world.ts'
test('校准窗口每个周期都能命中，失误可重试',()=>{
 for(let tower=0;tower<2;tower++)for(let k=0;k<3;k++){
   const samples=Array.from({length:200},(_,i)=>pulse(i/40,tower,k,0))
   assert.ok(samples.some(p=>p.hit)&&samples.some(p=>!p.hit))
   assert.ok(pulse(0,tower,k,3).half>pulse(0,tower,k,0).half)
 }
})
test('连线从左入口走向右出口，断开任一必经线即失败',()=>{
 const a=circuit()
 assert.equal(trace(a).complete,false)
 for(const [i,count] of [[0,3],[1,3],[5,3],[7,1],[8,3]])for(let k=0;k<count;k++)a[i]=turn(a[i])
 assert.ok(trace(a).complete)
 assert.ok(trace(solved).complete)
 for(const i of [3,0,1,4,7,8,5])assert.ok(!trace(solved.map((v,j)=>i===j?0:v)).complete)
})
test('存档校验排除越界坐标、损坏数据和无效章节',()=>{
 for(const s of [null,'','1','not json','{}',...([{x:90},{z:-70},{stage:6},{stage:1.2},{found:8}].map(v=>JSON.stringify({...initial,...v})))])assert.equal(readProgress(s),null)
 for(let i=0;i<6;i++){
  const s={...initial,stage:i,found:5,kept:true}
  assert.deepEqual(readProgress(JSON.stringify(s)),s)
 }
})
test('井口、建筑与圆形设备对玩家形成实体阻挡',()=>{
 const p={x:-42,z:-56}
 resolve(p,[]);assert.ok(distance(p,shaft)>=shaft.r+2.29)
 const q={x:1,z:0}
 resolve(q,[{x:0,z:0,r:2}]);assert.equal(q.x,2.34)
 resolve(q,[{x:2.4,z:0,w:5,d:5}]);assert.ok(q.x<0)
})
test('路线能绕过纪念碑并到达全部目标和档案',()=>{
 const obstacles=[{x:0,z:-15.3,w:8.5,d:3.5},{x:-3,z:1,r:1.2},{x:9,z:-9,r:1.2},{x:5,z:-11.5,w:1.56,d:.93},{x:-3,z:-9,r:.42}]
 const route=paths(obstacles)
 let from={x:initial.x,z:initial.z}
 for(const goal of [...missions,...records.map(r=>({...r,r:2.6}))]){
  const path=route(from,goal)
  assert.ok(path.length)
  for(const dest of path){
    for(let j=1;j<=200;j++){
      const p={x:from.x+(dest.x-from.x)*j/200,z:from.z+(dest.z-from.z)*j/200}
      const q={...p};resolve(q,obstacles)
      assert.ok(distance(p,q)<.01)
    }
    from=dest
  }
  assert.ok(distance(from,goal)<goal.r)
 }
})
