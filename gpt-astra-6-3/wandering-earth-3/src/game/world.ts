// World units are metres, Y up. Humans face +Z in bind pose. Default view looks north (-Z).
import type {Group,Object3D,Scene} from 'three'
export type Barrier = {x:number,z:number,r:number} | {x:number,z:number,w:number,d:number}
export type PolarBody = {
  root:Group
  pose:(time:number,stride:number,speed:number,gesture:number,look:number)=>void
}
export type Costume = 'officer'|'ambassador'|'researcher'|'guard'|'delegate'
export type CreateBody = (role:Costume,variant?:number,background?:boolean)=>PolarBody
export type Landscape = {
   height:(x:number,z:number)=>number
   update:(time:number,eye:Object3D)=>void
}
export type BuildLandscape = (scene:Scene)=>Landscape
export type Base = {barriers:Barrier[],update:(time:number)=>void}
export type BuildBase = (scene:Scene)=>Base
export const shaft={x:-51,z:-152,r:101}
export const sunDir=[-.49,.32,-.81] as const
