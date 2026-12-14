// Start tools/serve-master.mjs first. Use a dedicated browser session.
import {chromium} from 'playwright-core'
import {open} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'

const [file] = process.argv.slice(2)
if(!file)throw Error('Expected output .h264 file name')
const target=await open(file,'wx')
const browser=await chromium.connectOverCDP(execFileSync('agent-browser',['get','cdp-url'],{encoding:'utf8'}).trim())
const page=await browser.contexts()[0].newPage()
try {
  await page.exposeFunction('save',async data=>target.writeFile(Buffer.from(data,'base64')))
  page.on('console',m=>console.log(m.text()))
  page.on('pageerror',e=>console.error(e))
  await page.goto('http://127.0.0.1:5180/tools/master.html')
  await page.waitForFunction(()=>window.ready)
  await page.evaluate(async()=>{
    const {canvas,movie,FPS,FRAMES}=window
    const width=1920,height=1012
    movie.resize(width,height)
    let parts=[],bytes=0,count=0,error
    const encoder=new VideoEncoder({
      output(chunk){
        const a=new Uint8Array(chunk.byteLength)
        chunk.copyTo(a);parts.push(a);bytes+=a.length;count++
      },
      error(e){error=e}
    })
    encoder.configure({codec:'avc1.640028',width,height,framerate:FPS,bitrate:16500000,
      avc:{format:'annexb'},hardwareAcceleration:'prefer-hardware',latencyMode:'realtime'})
    async function flush(){
      await encoder.flush()
      const blob=new Blob(parts)
      parts=[]
      const base64=await new Promise((resolve,reject)=>{
        const reader=new FileReader()
        reader.onload=()=>resolve(reader.result.split(',')[1])
        reader.onerror=()=>reject(reader.error)
        reader.readAsDataURL(blob)
      })
      await window.save(base64)
    }
    const start=performance.now()
    for(let i=0;i<FRAMES;i++){
      movie.draw(i)
      const frame=new VideoFrame(canvas,{timestamp:Math.round(i*1e6/FPS),duration:Math.round(1e6/FPS)})
      encoder.encode(frame,{keyFrame:i%48===0});frame.close()
      if(error)throw error
      if(encoder.encodeQueueSize>=6)await new Promise(r=>encoder.addEventListener('dequeue',r,{once:true}))
      if(i%48===47 || i===FRAMES-1){
        await flush()
        if(count%480===0||i===FRAMES-1)console.log(count,'frames',bytes,'bytes',Math.round(count*1000/(performance.now()-start)),'fps')
      }
    }
    encoder.close()
    if(count!==FRAMES)throw Error('Missing frames')
  })
} finally {
  await target.close()
  await page.close()
  await browser.close()
}
