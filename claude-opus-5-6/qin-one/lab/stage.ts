/** 光照底座的冒烟页：石台、方块与圆球 */
import { BoxGeometry, Mesh, PlaneGeometry, SphereGeometry } from 'three'
import { BUMP, surfaceMaterial } from '../src/render/lit.ts'
import { Stage } from '../src/render/stage.ts'

const stage = new Stage({ canvas: document.querySelector('canvas')! })
const q = new URLSearchParams(location.search)
stage.setSun(Number(q.get('el') ?? 0.14), Number(q.get('az') ?? 1.15))
const ground = new Mesh(new PlaneGeometry(20000, 20000).rotateX(-Math.PI / 2), surfaceMaterial({ name: 'g', fragmentHead: BUMP, surface: 's.albedo=vec3(.36,.27,.18)*(.7+.5*fbm(P.xz*.6)); s.rough=.95; s.N=bump(s.N,P,fbm(P.xz*3.)*.12,1.);' }))
const box = surfaceMaterial({ name: 'b', surface: 's.albedo=vec3(.42,.4,.37)*(.7+.4*fbm3(P*1.5)); s.rough=.8;' })
const ball = surfaceMaterial({ name: 's', surface: 's.albedo=vec3(.72,.45,.2); s.rough=.28; s.metal=1.;' })
stage.scene.add(ground)
for (let i = 0; i < 40; i++) {
  const m = new Mesh(new BoxGeometry(1, 2 + (i % 5), 1), box); m.position.set((i % 8) * 4 - 14, 1 + (i % 5) / 2, -Math.floor(i / 8) * 9); m.castShadow = true; stage.scene.add(m)
}
const b = new Mesh(new SphereGeometry(1.2, 48, 32), ball); b.position.set(0, 1.2, 5); b.castShadow = true; stage.scene.add(b)
stage.camera.position.set(Number(q.get('x') ?? 6), Number(q.get('y') ?? 4), 16); stage.camera.lookAt(0, 2, -10)
stage.resize(); addEventListener('resize', () => stage.resize())
let last = 0
stage.renderer.setAnimationLoop(t => { t /= 1000; stage.render(t, Math.min(t - last, 0.1)); last = t; if (t > 1) document.title = 'ready' })
