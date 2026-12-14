export class Soundscape {
  ctx?:AudioContext
  out?:GainNode
  air?:AudioBuffer
  muted=false
  paused=false
  init(){
    if(!window.AudioContext)return
    if(this.ctx){void this.ctx.resume();return}
    const c=this.ctx=new AudioContext(),out=this.out=c.createGain()
    out.gain.value=.0001;out.connect(c.destination)
    const buf=this.air=c.createBuffer(1,c.sampleRate*4,c.sampleRate)
    const data=buf.getChannelData(0)
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
    for(const [freq,loud,speed] of [[340,.31,.071],[1120,.045,.149],[104,.67,.029]]){
      const n=c.createBufferSource(),filter=c.createBiquadFilter(),g=c.createGain()
      n.buffer=buf;n.loop=true;filter.type='lowpass';filter.frequency.value=freq;g.gain.value=loud
      n.connect(filter).connect(g).connect(out);n.start(0,Math.random()*3)
      const osc=c.createOscillator(),vol=c.createGain();osc.frequency.value=speed;vol.gain.value=loud*.56
      osc.connect(vol).connect(g.gain);osc.start()
    }
    for(const [i,note] of [55,82.41,110.1,164.82,220,277.18].entries()){
      const s=c.createOscillator(),g=c.createGain(),lfo=c.createOscillator(),mod=c.createGain()
      s.frequency.value=note;g.gain.value=.026/(i*.4+1)
      lfo.frequency.value=.025+i*.007;mod.gain.value=g.gain.value*.92
      lfo.connect(mod).connect(g.gain);s.connect(g).connect(out);lfo.start();s.start()
    }
    this.sync()
  }
  sync(){if(this.ctx&&this.out)this.out.gain.setTargetAtTime(this.muted||this.paused?.0001:.55,this.ctx.currentTime,.14)}
  chime(freq=630,length=.15,amp=.09,delay=0,end=freq){
    const c=this.ctx;if(!c)return
    const s=c.createOscillator(),g=c.createGain(),t=c.currentTime+delay
    s.frequency.setValueAtTime(freq,t);s.frequency.exponentialRampToValueAtTime(end,t+length)
    g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(amp,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+length)
    s.connect(g).connect(this.out!);s.start(t);s.stop(t+length)
  }
  noise(freq=1400,amp=.34,length=.22){
    const c=this.ctx;if(!c)return
    const s=c.createBufferSource(),g=c.createGain(),f=c.createBiquadFilter(),t=c.currentTime
    s.buffer=this.air!;f.type='lowpass';f.frequency.value=freq;f.frequency.exponentialRampToValueAtTime(110,t+length)
    g.gain.setValueAtTime(amp,t);g.gain.exponentialRampToValueAtTime(.0001,t+length)
    s.connect(f).connect(g).connect(this.out!);s.start(t,Math.random()*.7);s.stop(t+length)
  }
  step(){this.noise(3500+Math.random()*1700,.28,.26);this.chime(104,.18,.1,0,43)}
  confirm(){[550,825,1100].forEach((f,i)=>this.chime(f,.38,.063,i*.084))}
  ignite(){this.noise(3200,1.4,2.84);this.chime(178,2,.39,0,26)}
  depart(){[55,110,164.8,220,277.2,329.6,440,659.2,880].forEach((f,i)=>this.chime(f,8,.28/(1+i*.15),i*1.23,f*1.002))}
  dispose(){void this.ctx?.close()}
}
