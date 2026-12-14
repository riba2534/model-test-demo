import { compose } from './score.ts'
const wave = compose()
postMessage(wave, { transfer: [wave.buffer] })
