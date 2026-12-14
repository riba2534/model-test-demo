// A fixed build isolates a lengthy video export from edits to the player.
import { build,preview } from 'vite'
const outDir=process.argv[2]||'dist/master'
const buildSettings={outDir,rollupOptions:{input:'tools/master.html'}}
await build({build:buildSettings,publicDir:false})
await preview({build:buildSettings,preview:{port:5180,host:'127.0.0.1',strictPort:true}})
