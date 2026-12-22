/** 方阵远近一致性的实验页：?p=x,y,z&t=x,y,z&el=&az=&form=&torch= */
import { Stage } from '../src/render/stage.ts'
import { G } from '../src/render/shared.ts'
import { Formation } from '../src/world/formation.ts'
import { Crowd } from '../src/world/crowd.ts'
import { Ground } from '../src/world/ground.ts'
import { CPU_H, CPU_W, FB_H, FB_W } from '../src/world/board.ts'
import { FB_ADDR } from '../src/sim/types.ts'
import { FIGURE_POSE, FIGURE_SURFACE, sculpt, toGeometry } from '../src/figures/index.ts'

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d), vec = (k: string, d: string) => (q.get(k) ?? d).split(',').map(Number) as [number, number, number]
const stage = new Stage({ canvas: document.querySelector('canvas')! })
stage.setSun(num('el', 0.16), num('az', 1.1))
const map = new Uint16Array(CPU_W * CPU_H * 4)
for (let y = 0; y < CPU_H; y++) for (let x = 0; x < CPU_W; x++) {
  const o = (y * CPU_W + x) * 4, bx = x % 250, by = y % 420
  if (bx < 230 && by < 400 && (y % 6 === 0 || x % 24 === 0 || (x % 24 < 6 && y % 24 < 8))) { map[o] = ((x / 24) | 0) * 60 + ((y / 6) | 0) + 1; map[o + 1] = (x + y) % 200; map[o + 2] = 1 | (4 << 4) | (((x / 250) | 0) % 5) << 8 }
}
const f = new Formation({ map } as never)
for (let i = 0; i < 12000; i++) f.setNet(i, Math.random() < 0.5 ? 1 : 0, -10)
for (let i = 0; i < 65536; i++) if (i < 14000 || Math.random() < 0.08) f.setWord(i, Math.random() < 0.7 ? (Math.random() * 2 ** 32) >>> 0 : (Math.random() * 65536) >>> 0, -10)
const c2 = document.createElement('canvas'); c2.width = FB_W; c2.height = FB_H; const g2 = c2.getContext('2d')!
g2.fillStyle = '#fff'; g2.font = '900 64px serif'; g2.textAlign = 'center'; g2.fillText('秦一号', 128, 70)
const img = g2.getImageData(0, 0, FB_W, FB_H).data
for (let a = 0; a < 3072; a++) { let w = 0; for (let k = 0; k < 8; k++) if (img[(a * 8 + k) * 4]! > 110) w |= (((a >> 5) % 90 < 60 ? 1 : 3) << (k * 4)); f.setWord(FB_ADDR + a, w >>> 0, -10) }
f.uniforms.fForm.value = num('form', 1); G.uTorch.value = num('torch', 0); f.uniforms.fSnow.value = num('snow', 0)
if (num('el', 0.16) < 0) stage.sky.state.stars = 1
const lib = await sculpt(['soldier', 'scribe']), G4 = lib.soldier.map(toGeometry)
const crowd = new Crowd(stage.renderer, f, { soldier: G4, scribe: lib.scribe.map(toGeometry), pose: FIGURE_POSE, surface: FIGURE_SURFACE })
const ground = new Ground(stage.renderer, f)
crowd.range.lod = [14, 60, 240, num('far', 800)]; ground.uniforms.gFade.value = num('far', 800)
stage.scene.add(ground.mesh, crowd.group)
stage.shadows.onCascade = (c, cam) => crowd.cascade(c, cam)
const p = vec('p', '0,300,30'), t = vec('t', '0,0,-1400')
stage.camera.position.set(...p); stage.camera.lookAt(...t); stage.camera.fov = num('fov', 45)
stage.resize(); addEventListener('resize', () => stage.resize())
Object.assign(window, { stage, crowd, ground, formation: f, dbg: () => crowd.group.children.map(c => { const m = c as never as { visible: boolean; geometry: { instanceCount: number; index: { count: number } }; material: { name: string } }; return [m.material.name, m.visible, m.geometry.instanceCount, m.geometry.index.count] }) })
let last = 0, n = 0, acc = 0
stage.renderer.setAnimationLoop(ms => {
  const time = ms / 1000, dt = Math.min(time - last, 0.1); last = time
  f.uniforms.fClock.value = time
  stage.camera.updateMatrixWorld(); ground.update(stage.renderer); crowd.update(stage.camera); ground.uniforms.gFade.value = crowd.reach
  stage.render(time, dt); crowd.endShadow()
  if (++n > 20) { acc += dt; (window as unknown as { fps: number }).fps = (n - 20) / acc }
  if (n === 40) document.title = 'ready'
  ;(window as unknown as { info: unknown }).info = { drawn: crowd.drawn, tris: stage.renderer.info.render.triangles }
})
