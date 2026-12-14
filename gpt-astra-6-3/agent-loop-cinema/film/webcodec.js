export async function project(canvas,render,{fps=60,from=0,to,bitrate=53000000}){
  const encConf={codec:'avc1.640034',width:canvas.width,height:canvas.height,hardwareAcceleration:'prefer-hardware',latencyMode:'realtime',bitrate,framerate:fps,avc:{format:'annexb'}}
  if(!(await VideoEncoder.isConfigSupported(encConf)).supported)throw Error('H264 hardware encoder unavailable')
  let error,uploaded=Promise.resolve(),queue=[],bytes=0,frames=0
  const encoder=new VideoEncoder({
    output:chunk=>{
      const a=new Uint8Array(chunk.byteLength);chunk.copyTo(a);queue.push(a);frames++;bytes+=a.length
    },error:e=>error=e})
  encoder.configure(encConf)
  const flush=async()=>{
    await uploaded
    const payload=new Blob(queue);queue=[];bytes=0
    uploaded=fetch('/frames',{method:'POST',body:payload}).then(r=>{if(!r.ok)throw Error('write failed')})
  }
  const start=performance.now()
  for(let i=from;i<to;i++){
    if(error)throw error
    if(encoder.encodeQueueSize>4)await new Promise(resolve=>encoder.addEventListener('dequeue',resolve,{once:true}))
    render(i/fps)
    const frame=new VideoFrame(canvas,{timestamp:Math.round(i/fps*1e6),duration:Math.round(1e6/fps)})
    encoder.encode(frame,{keyFrame:i%120===0||i===from});frame.close()
    if(i%36===0)await new Promise(resolve=>setTimeout(resolve,0))
    if(bytes>2e6)await flush()
    if((i+1-from)%180===0)console.log('render',i+1,'/',to,((i+1-from)*1000/(performance.now()-start)).toFixed(1),'fps')
  }
  await encoder.flush();encoder.close()
  await flush();await uploaded
  if(frames!==to-from)throw Error('Incomplete render '+frames)
  return [frames,Math.round((performance.now()-start)/1000)]
}
