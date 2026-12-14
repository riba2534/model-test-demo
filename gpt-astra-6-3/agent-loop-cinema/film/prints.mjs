import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const out=process.env.OUT||path.join(os.homedir(),'Downloads/Agent-Loop-Cinema')
const shots=['question:.86','package:.754','attend:.76','call:.17','edit:.74','outro:.82']
const magick=(...args)=>execFileSync('magick',args)
execFileSync(process.execPath,['film/shoot.mjs','cover','cover:0:poster:keyart',...shots.map((s,i)=>s+':clean:thumb'+i)],{env:{...process.env,W:'3840'},stdio:'inherit'})
fs.mkdirSync('build/stills',{recursive:true})
fs.copyFileSync('build/cover.png',path.join(out,'封面_4K.png'))
magick('build/cover.png','-resize','1920x',path.join(out,'封面.png'))
magick('build/keyart.png','-resize','2400x','-quality','90','build/stills/poster.webp')
magick('build/keyart.png','-resize','1200x','-quality','87','build/stills/share.jpg')
for(const i of shots.keys())magick('build/thumb'+i+'.png','-resize','520x','-quality','85','build/stills/'+i+'.webp')
