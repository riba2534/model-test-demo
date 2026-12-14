import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFileSync} from 'node:child_process'
const output=process.env.OUT||path.join(os.homedir(),'Downloads/Agent-Loop-Cinema')
const ff=(...args)=>execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-y',...args],{stdio:'inherit'})
const master=path.join(output,'Agent-Loop-4K.mp4'),mix=path.join(output,'mix.wav')
const flags=['-color_trc','bt709','-colorspace','bt709','-color_primaries','bt709','-movflags','+faststart+write_colr','-metadata','title=Claude Code 的 Agent Loop','-metadata','artist=@riba2534']
const meta=['-bsf:v','h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1:tick_rate=120/1']
const probe=file=>JSON.parse(execFileSync('ffprobe',['-loglevel','error','-show_streams','-print_format','json',file]))
if(!fs.existsSync(mix))throw Error('Run sound/mix.py first')
ff('-r','60','-i','build/master.h264','-i',mix,'-c:v','copy',...meta,'-c:a','aac','-b:a','224k',...flags,master)
for(const [key,height,bitrate] of [['1080p',1080,'6200k'],['720p',720,'2700k']]){
  const w=height*16/9
  const name=path.join(output,'Agent-Loop-'+key+'.mp4')
  ff('-threads','3','-i',master,'-filter_threads','3','-vf','scale='+w+':'+height+':flags=lanczos,format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709',
     '-c:v','h264_videotoolbox','-b:v',bitrate,'-g','120','-bf','0','-profile:v','high','-c:a','copy',...flags,name)
}
for(const [key,width] of [['4K',3840],['1080p',1920],['720p',1280]]){
  const file=path.join(output,'Agent-Loop-'+key+'.mp4')
  const [v,a]=probe(file).streams
  const expected=Math.ceil(JSON.parse(fs.readFileSync('web/data/timeline.json')).total*60)
  if(v.width!==width||+v.nb_frames!==expected||v.r_frame_rate!=='60/1'||Math.abs(+v.duration-a.duration)>.025||v.color_transfer!=='bt709'||a.codec_name!=='aac')throw Error('Check export: '+file)
  console.log(key,v.nb_frames,v.r_frame_rate,v.duration,a.duration,v.color_space,v.color_transfer,a.sample_rate,fs.statSync(file).size)
}
