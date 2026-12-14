import type { VehicleId } from '../data/tanks.ts'
import { buildT34Model, buildIS2Model, buildSU100Model } from './models-ussr.ts'
import { buildPantherModel, buildTigerModel, buildJagdpantherModel } from './models-germany.ts'
import type { TankModelGeometry } from './modelCommon.ts'

export type { TankModelGeometry }

export function buildTankModelGeometry(id: VehicleId): TankModelGeometry {
  switch (id) {
    case 't34_85':
      return buildT34Model()
    case 'is2':
      return buildIS2Model()
    case 'su100':
      return buildSU100Model()
    case 'panther':
      return buildPantherModel()
    case 'tiger1':
      return buildTigerModel()
    case 'jagdpanther':
      return buildJagdpantherModel()
  }
}
