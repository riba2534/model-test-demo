import { DataTexture, FloatType, NearestFilter, RGBAFormat, RGBAIntegerFormat, RGIntegerFormat, UnsignedIntType, UnsignedShortType, Vector2, Vector4, type Texture } from 'three'
import type { Chip } from '../sim/types.ts'
import { FB_ADDR } from '../sim/types.ts'
import { BANK_CELLS, BANK_PITCH, BOARD_Z0, CELLS, CPU, CPU_H, CPU_W, DISK, DISPLAY, PIXEL_CELLS, FB_H, RAM_U_LEFT, RAM_U_RIGHT, RAM_V, S, SPINE } from './board.ts'

/** 旗色（线性），下标即内存半字节与显存像素值。0 为不举旗 */
export const PALETTE: readonly [number, number, number][] = [
  [0.05, 0.045, 0.04], [0.82, 0.79, 0.72], [0.012, 0.012, 0.014], [0.62, 0.028, 0.02], [0.4, 0.02, 0.05], [0.8, 0.2, 0.02], [0.85, 0.5, 0.035], [0.72, 0.6, 0.3],
  [0.06, 0.4, 0.09], [0.02, 0.24, 0.17], [0.1, 0.46, 0.42], [0.03, 0.17, 0.52], [0.035, 0.05, 0.28], [0.24, 0.05, 0.34], [0.33, 0.12, 0.045], [0.27, 0.26, 0.25],
]

/** 方阵的动态状态：全部着色阶段共用同一份数据，保证远近一致 */
export class Formation {
  readonly uniforms = {
    fMap: { value: null as Texture | null },
    fNet: { value: null as Texture | null },
    fRam: { value: null as Texture | null },
    /** 演示时钟（秒），信号在此时间轴上传播 */
    fClock: { value: 0 },
    /** 每名传令兵耗时（秒） */
    fStep: { value: 0.004 },
    /** 布线传播在驰道旁长队列上的每人耗时 */
    fTraceStep: { value: 0.0006 },
    /** 0 为匀整方阵，1 为已成计算机队列 */
    fForm: { value: 1 },
    /** 是否在举旗：0 全体偃旗 */
    fLive: { value: 1 },
    /** 引力上托：x 为已上升秒数，y 为强度 */
    fLift: { value: new Vector2(0, 0) },
    /** 总线现值与前值：x 数据、y 地址；z 为翻转时刻 */
    fBus: { value: new Uint32Array(4) },
    fBusT: { value: 0 },
    /** 外存书写波：x 为起始时刻，y 为强度，z 为中心 u，w 为宽度 */
    fDisk: { value: new Vector4(-100, 0, 0.5, 0.2) },
    /** 高亮：x、y 为站位，z 为半径，w 为强度 */
    fMark: { value: new Vector4(0, 0, 0, 0) },
    /** 关注的信号编号 + 1，0 为无 */
    fTrace: { value: 0 },
    fPalette: { value: PALETTE.flatMap(c => c) },
    fSnow: { value: 0 },
  }
  readonly net: Float32Array
  readonly ram = new Uint32Array(65536 * 2)
  private readonly netTex: DataTexture
  private readonly ramTex: DataTexture
  private readonly times: Float32Array

  constructor(chip: Chip | null) {
    const map = new DataTexture(chip ? chip.map : new Uint16Array(4), chip ? CPU_W : 1, chip ? CPU_H : 1, RGBAIntegerFormat, UnsignedShortType)
    map.internalFormat = 'RGBA16UI'; map.minFilter = map.magFilter = NearestFilter; map.needsUpdate = true
    this.uniforms.fMap.value = map
    this.net = new Float32Array(256 * 256 * 4).fill(-1000)
    for (let i = 0; i < 65536; i++) { this.net[i * 4] = 0; this.net[i * 4 + 2] = 0 }
    this.netTex = new DataTexture(this.net, 256, 256, RGBAFormat, FloatType)
    this.netTex.minFilter = this.netTex.magFilter = NearestFilter; this.netTex.needsUpdate = true
    this.uniforms.fNet.value = this.netTex
    this.times = new Float32Array(this.ram.buffer)
    for (let i = 0; i < 65536; i++) this.times[i * 2 + 1] = -1000
    this.ramTex = new DataTexture(this.ram, 256, 256, RGIntegerFormat, UnsignedIntType)
    this.ramTex.internalFormat = 'RG32UI'; this.ramTex.minFilter = this.ramTex.magFilter = NearestFilter; this.ramTex.needsUpdate = true
    this.uniforms.fRam.value = this.ramTex
  }

  /** 某信号在时刻 t 变为 value */
  setNet(net: number, value: number, t: number): void {
    const o = net * 4, d = this.net
    if (d[o] === value) return
    d[o + 2] = d[o]!; d[o + 3] = d[o + 1]!; d[o] = value; d[o + 1] = t
    this.netTex.needsUpdate = true
  }

  /** 整体同步。spread 为各信号错开的时长，使画面呈涟漪而非整齐跳变 */
  setNets(values: Uint8Array, t: number, spread = 0): void {
    const d = this.net
    for (let i = 0; i < values.length; i++) {
      const o = i * 4, v = values[i]!
      if (d[o] === v) continue
      d[o + 2] = d[o]!; d[o + 3] = d[o + 1]!; d[o] = v; d[o + 1] = t - spread * ((i * 0.618) % 1)
    }
    this.netTex.needsUpdate = true
  }

  setWord(addr: number, word: number, t: number): void {
    if (this.ram[addr * 2] === word) { this.times[addr * 2 + 1] = t; this.ramTex.needsUpdate = true; return }
    this.ram[addr * 2] = word; this.times[addr * 2 + 1] = t
    this.ramTex.needsUpdate = true
  }

  setAllWords(words: Uint32Array, t: number): void {
    for (let i = 0; i < 65536; i++) if (this.ram[i * 2] !== words[i]) { this.ram[i * 2] = words[i]!; this.times[i * 2 + 1] = t }
    this.ramTex.needsUpdate = true
  }

  setBus(data: number, addr: number, t: number): void {
    const b = this.uniforms.fBus.value
    b[2] = b[0]!; b[3] = b[1]!; b[0] = data >>> 0; b[1] = addr >>> 0
    this.uniforms.fBusT.value = t
  }
}

const D = DISPLAY, f1 = (n: number) => Number.isInteger(n) ? `${n}.` : `${n}`

/** 站位 → 士兵。顶点着色、阵图烘焙、地面着色共用 */
export const FORMATION = /* glsl */ `
precision highp usampler2D; precision highp int;
uniform usampler2D fMap; uniform sampler2D fNet; uniform usampler2D fRam;
uniform float fClock, fStep, fTraceStep, fForm, fLive, fBusT, fSnow; uniform vec2 fLift; uniform uvec4 fBus; uniform vec4 fDisk, fMark; uniform float fTrace; uniform vec3 fPalette[16];
#define CS ${S}
#define BZ0 ${f1(BOARD_Z0)}
#define CELLS ${CELLS}
const int K_NONE=0,K_CHIP=1,K_RAM=2,K_SHOW=3,K_SCRIBE=4,K_RESERVE=5,K_TRACE=6,K_LEAVING=7;
struct Man { int kind; float white; float black; vec3 color; float hue; float yaw; float busy; float form; int block; float glow; };
float cellHash(ivec2 c){ uint h=uint(c.x)*374761393u+uint(c.y)*668265263u; h=(h^(h>>13))*1274126177u; return float((h^(h>>16))&0xffffffu)/16777215.; }
vec2 cellPos(ivec2 c){ return vec2((float(c.x-CELLS/2)+.5)*CS, BZ0-(float(c.y)+.5)*CS); }
/** 信号沿队列传到第 d 人时的取值，返回举黑旗的程度 0–1 */
float signalAt(uint net, float d){
  vec4 s=texelFetch(fNet, ivec2(int(net)&255,int(net)>>8),0);
  float a=fClock-d*fStep; const float W=.16;
  if(a>=s.y) return mix(s.z,s.x,smoothstep(0.,W,a-s.y));
  if(a>=s.w) return mix(1.-s.z,s.z,smoothstep(0.,W,a-s.w));
  return 1.-s.z;
}
float busAt(int bit, bool addr, float d){ uint now=addr?fBus.y:fBus.x, old=addr?fBus.w:fBus.z; float a=fClock-fBusT-d*fTraceStep;
  return mix(float((old>>uint(bit))&1u),float((now>>uint(bit))&1u),smoothstep(0.,.18,a)); }
bool inRect(ivec2 c, ivec4 r){ return c.x>=r.x&&c.y>=r.y&&c.x<r.x+r.z&&c.y<r.y+r.w; }

/** 中军四角外侧的走线：嵌套的折线把总线各位引向两翼内存。q 为镜像到同一象限后的坐标 */
bool traceCell(ivec2 q, out int lane, out float d){
  // q.x：距主驰道边缘；q.y：距中军边缘
  lane=-1; d=0.; if(q.x<0||q.y<0||q.x>=704||q.y>=1520) return false;
  int k=q.x/21, r=q.x-k*21; int turn=1470-k*45;
  if(k<32 && r<9 && q.y<turn+min(r,8)){ int ch=turn-14; if(q.y<ch||r+ (q.y-ch)/2<12){ lane=k; d=float(q.y); return true; } }
  int j=(1470+8-q.y); if(j>=0){ int k2=j/45, r2=j-k2*45; if(k2<32 && r2<9 && q.x>=k2*21+(8-r2)){ lane=k2; d=float(1470-k2*45+q.x-k2*21); return true; } }
  return false;
}
/** 走线之间填充的小方阵：像主板上的零星元件 */
bool partCell(ivec2 q){
  if(q.x<0||q.y<0||q.x>=704||q.y>=1520) return false;
  int j=1478-q.y; int k2=j/45, r2=j-k2*45; if(j<0||k2>=32||r2<14||r2>40) return false;
  if(q.x<(k2+1)*21+16) return false; int bu=q.x/58; float h=cellHash(ivec2(bu,k2)); if(h<.34) return false;
  int ru=q.x-bu*58; return ru>4 && ru<(h>.7?54:34);
}

Man manAt(ivec2 c, bool wantState){
  Man m; m.kind=K_NONE; m.white=0.; m.black=0.; m.color=vec3(0); m.hue=0.; m.yaw=0.; m.busy=0.; m.block=0; m.glow=0.; m.form=1.;
  if(c.x<0||c.y<0||c.x>=CELLS||c.y>=CELLS) return m;
  // 成阵的推进：自塔前向远处扩散
  float rr=length(vec2(c-ivec2(CELLS/2,0)))/6870.; float fm=clamp((fForm*1.32-rr)/.32+ (cellHash(c)-.5)*.05,0.,1.); m.form=fForm>=1.?1.:fm;
  bool standing=false;
  if(inRect(c, ivec4(${CPU.u},${CPU.v},${CPU.w},${CPU.h}))){
    ivec2 l=c-ivec2(${CPU.u},${CPU.v}); uvec4 t=texelFetch(fMap,l,0);
    if(t.x>0u){ m.kind=K_CHIP; m.block=int(t.z>>8u)&15; m.yaw=3.14159265-float((t.z>>4u)&7u)*.78539816; m.hue=float(t.z&15u);
      if(wantState){ float b=signalAt(t.x-1u,float(t.y)); m.black=b; m.white=1.-b; vec4 s=texelFetch(fNet,ivec2(int(t.x-1u)&255,int(t.x-1u)>>8),0); m.busy=exp(-max(fClock-float(t.y)*fStep-s.y,0.)*3.)*step(s.y,fClock-float(t.y)*fStep);
        if(fTrace>0.&&float(t.x)==fTrace) m.glow=1.; } }
  } else if(inRect(c, ivec4(${D.u},${D.v},${D.w},${D.h}))){
    m.kind=K_SHOW;
    if(wantState){ ivec2 l=c-ivec2(${D.u},${D.v}); int x=l.x/${PIXEL_CELLS}, y=${FB_H - 1}-l.y/${PIXEL_CELLS}; int a=${FB_ADDR}+(y*256+x)/8; uvec2 w=texelFetch(fRam,ivec2(a&255,a>>8),0).xy;
      int nib=int((w.x>>uint((x&7)*4))&15u); float age=fClock-uintBitsToFloat(w.y); m.color=fPalette[nib]; float up=smoothstep(0.,.35,age-cellHash(c)*.25); m.white=nib==0?0.:mix(.35,1.,up); m.black=m.white; m.busy=exp(-max(age,0.)*2.5); m.hue=float(nib); }
  } else {
    int side=c.x<${CELLS / 2}?0:1; int bu=side==0?c.x-${RAM_U_LEFT}:c.x-${RAM_U_RIGHT}; int bv=c.y-${RAM_V};
    if(bu>=0&&bu<${BANK_PITCH * 4}&&bv>=0&&bv<${BANK_PITCH * 8}){
      ivec2 b=ivec2(bu,bv)/${BANK_PITCH}; ivec2 l=ivec2(bu,bv)-b*${BANK_PITCH};
      if(l.x<${BANK_CELLS}&&l.y<${BANK_CELLS}){ ivec2 q=l&15; if(q.x<15&&q.y<15){ m.kind=K_RAM;
        if(wantState){ int a=(b.x+side*4+b.y*8)*1024+(l.x>>4)+(l.y>>4)*32; uvec2 w=texelFetch(fRam,ivec2(a&255,a>>8),0).xy; int i=(q.x>>2)+(q.y>>3)*4; int nib=int((w.x>>uint(i*4))&15u); float age=fClock-uintBitsToFloat(w.y);
          float up=smoothstep(0.,.4,age-float(q.x+q.y)*.012); m.color=fPalette[nib]; m.white=nib==0?0.:mix(.2,1.,up); m.busy=exp(-max(age,0.)*1.6)*step(0.,age); m.hue=float(nib); } } }
    } else if(c.y>=${DISK.v}&&c.y<${DISK.v + DISK.h}&&c.x>=${DISK.u}&&c.x<${DISK.u + DISK.w}){
      ivec2 l=c-ivec2(${DISK.u},${DISK.v}); if((l.y&3)<3&&(l.x%7)<6&&(l.x%186)<176&&(l.y%98)<90){ m.kind=K_SCRIBE;
        if(wantState){ float x=float(l.x)/${DISK.w}.; float a=fClock-fDisk.x-abs(x-fDisk.z)*1.6; m.busy=fDisk.y*smoothstep(0.,.2,a)*exp(-max(a,0.)*.7)*smoothstep(fDisk.w,fDisk.w*.6,abs(x-fDisk.z)); } }
    } else if(c.y<${RAM_V - 48}&&c.y>=${D.v}&&(c.x>=${RAM_U_LEFT}&&c.x<${RAM_U_LEFT + BANK_PITCH * 4 - 32}||c.x>=${RAM_U_RIGHT}&&c.x<${RAM_U_RIGHT + BANK_PITCH * 4 - 32})){
      int uu=side==0?c.x-${RAM_U_LEFT}:c.x-${RAM_U_RIGHT}; ivec2 l=ivec2(uu%136,(c.y-${D.v})%100); if(l.x<124&&l.y<88){ m.kind=K_RESERVE; m.block=(uu/136)%3; }
    } else {
      int du=c.x<${CELLS / 2}?${SPINE.u}-1-c.x:c.x-${SPINE.u + SPINE.w}; int dv=c.y<${CELLS / 2}?${CPU.v}-40-c.y:c.y-${CPU.v + CPU.h}-40; int lane; float d;
      if(du>=0&&dv>=0&&du<704&&(c.y-${RAM_V})%${BANK_PITCH}<${BANK_CELLS}){ if(traceCell(ivec2(du,dv),lane,d)){ m.kind=K_TRACE; m.block=lane; bool addr=side==1; m.yaw=dv<1470-lane*45?(c.y<${CELLS / 2}?3.14159:0.):(side==0?1.5708:-1.5708);
          if(wantState){ float b=busAt(addr?lane&15:lane,addr,d); m.black=b; m.white=1.-b; m.busy=exp(-max(fClock-fBusT-d*fTraceStep,0.)*2.); } }
        else if(partCell(ivec2(du,dv))){ m.kind=K_RESERVE; m.block=(dv/45)%3; } }
    }
  }
  if(fForm<1.){
    // 匀整方阵：每 128 人留一条巷道
    ivec2 g=c&127; bool uni=g.x<122&&g.y<122; if(m.kind==K_NONE){ if(uni&&m.form<.96) m.kind=K_LEAVING; }
    m.white*=smoothstep(.8,1.,m.form); m.black*=smoothstep(.8,1.,m.form); if(!uni&&m.kind!=K_LEAVING&&m.form<.04) m.kind=K_NONE;
  }
  m.white*=fLive; m.black*=fLive;
  if(fMark.w>0.){ float q=length(vec2(c)-fMark.xy); m.glow=max(m.glow,fMark.w*smoothstep(fMark.z+1.,fMark.z,q)); }
  return m;
}
/** 成阵途中的位移（站位为单位）与是否在走动 */
vec2 formShift(ivec2 c, Man m, out float moving){
  moving=0.; if(fForm>=1.||m.form<=0.||m.form>=1.) return vec2(0);
  ivec2 g=c>>4; float a=cellHash(g)*6.2831853; vec2 dir=abs(cos(a))>.7?vec2(sign(cos(a)),0.):vec2(0.,sign(sin(a)));
  moving=smoothstep(0.,.08,m.form)*smoothstep(1.,.92,m.form); float A=5.+9.*cellHash(g+7);
  if(m.kind==K_LEAVING) return dir*A*1.6*m.form; return dir*A*sin(m.form*3.14159265);
}
vec3 robeOf(ivec2 c, Man m){ float h=cellHash(c+ivec2(91,17));
  if(m.kind==K_SCRIBE) return mix(vec3(.34,.30,.24),vec3(.16,.17,.2),h*h);
  if(m.kind==K_CHIP) return mix(vec3(.115,.022,.016),vec3(.075,.03,.022),h);
  if(m.kind==K_SHOW) return mix(vec3(.028,.026,.03),vec3(.05,.04,.04),h);
  if(m.kind==K_RESERVE) return m.block==0?mix(vec3(.12,.028,.02),vec3(.08,.03,.02),h):m.block==1?mix(vec3(.04,.065,.045),vec3(.06,.07,.04),h):mix(vec3(.05,.06,.085),vec3(.07,.06,.06),h);
  return h<.4?mix(vec3(.13,.075,.04),vec3(.09,.05,.03),h*2.5):h<.75?vec3(.105,.032,.022):h<.9?vec3(.045,.06,.042):vec3(.15,.12,.085); }
`
