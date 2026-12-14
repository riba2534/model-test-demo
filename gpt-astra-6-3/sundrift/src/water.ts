import type * as T from 'three'
import type { Game } from './game'
import { makeCourse } from './waterCourse'
import { makeWake } from './waterWake'

export function makeWater(scene: T.Scene) {
  const course = makeCourse(scene)
  const wake = makeWake(scene)
  return (game: Game, night: boolean) => {
    course(game, night)
    wake(game, night)
  }
}
