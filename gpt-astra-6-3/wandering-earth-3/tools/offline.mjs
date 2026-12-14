import {build} from 'vite'
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
const file=process.argv[2]
assert.ok(file?.endsWith('.html'),'Pass a new .html output path')
const {output}=await build({configFile:false,publicDir:'art',build:{
 write:false,copyPublicDir:false,target:'es2022',modulePreload:false,rollupOptions:{output:{inlineDynamicImports:true}}
}})
const styles=output.find(item=>item.fileName.endsWith('.css'))
const script=output.find(item=>item.type==='chunk')
const asset=name=>output.find(item=>item.fileName===name).source
const data=async(name,type)=>'data:'+type+';base64,'+(await readFile('art/'+name)).toString('base64')
const css=styles.source.replace('/manrope.woff2',await data('manrope.woff2','font/woff2')).replace('/ueg.svg',await data('ueg.svg','image/svg+xml'))
const notice=(await readFile('art/manrope-OFL.txt','utf8'))+'\n'+await readFile('node_modules/three/LICENSE','utf8')
const html=asset('index.html')
 .replace('/orbit.svg',await data('orbit.svg','image/svg+xml'))
 .replace(/<link rel="stylesheet"[^>]+>/,()=>'<style>'+css+'</style>')
 .replace(/<script type="module"[^>]*><\/script>/,'')
 .replace('</body>',()=>'<script type="module">'+script.code.replace(/<\/script/gi,'<\\/script')+'</script>\n<!--\n'+notice+'\n-->\n</body>')
assert.doesNotMatch(html,/(?:src|href)="\/|url\(\/|\.(?:mp4|m3u8|m4s|webm|webp)\b/i)
assert.ok(html.includes('type="module"')&&html.includes('data:font/woff2'))
await writeFile(file,html,{flag:'wx'})
console.log(file,Buffer.byteLength(html))
