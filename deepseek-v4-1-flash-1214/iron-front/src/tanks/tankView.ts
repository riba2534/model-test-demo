import * as THREE from 'three'
import type { Quality } from '../config.ts'
import type { TankView } from '../contracts.ts'
import type { ShellType, TankSpec } from '../data/tanks.ts'
import type { TankState } from '../types.ts'

export function createTankView(_spec: TankSpec, _quality: Quality): TankView {
  const root = new THREE.Group()
  const view: TankView = {
    root,
    update(_tank: TankState, _dt: number, _time: number) {},
    onFire(_shell: ShellType) {},
    setVisible(visible: boolean) {
      root.visible = visible
    },
    setDestroyed(_destroyed: boolean) {},
    getMuzzleWorldPosition(out: THREE.Vector3) {
      return out.set(0, 2, 0)
    },
    getTurretWorldPosition(out: THREE.Vector3) {
      return out.set(0, 2.5, 0)
    },
    dispose() {},
  }
  return view
}
