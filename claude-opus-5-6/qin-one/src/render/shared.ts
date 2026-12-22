import { AddEquation, Color, ConstantAlphaFactor, Matrix4, OneFactor, Vector2, Vector3, Vector4, type IUniform, type Texture } from 'three'

export const MAX_LIGHTS = 12
export const MAX_SUNS = 3
/** 日影级联数。四级拼成 2 × 2 的一张深度图 */
export const CASCADES = 4

/** 所有材质按引用共享的全局 uniform。改 value 即对全部材质生效 */
export const G = {
  uTime: { value: 0 },
  uCam: { value: new Vector3() },
  uSunDir: { value: Array.from({ length: MAX_SUNS }, () => new Vector3(0, 1, 0)) },
  /** 到达地面的日照（已乘大气透过率），0 号日投影 */
  uSunCol: { value: Array.from({ length: MAX_SUNS }, () => new Color(0, 0, 0)) },
  /** 环境光立方：+x -x +y -y +z -z 六个朝向的辐照度 / π */
  uAmb: { value: Array.from({ length: 6 }, () => new Vector3()) },
  uSkyLut: { value: null as Texture | null },
  /** x 地面消光系数，y 尘层标高，z 尘色权重，w 远雾倍率 */
  uAir: { value: new Vector4(1.0e-4, 420, 0.4, 1) },
  uDust: { value: new Color(0.62, 0.46, 0.3) },
  uShadowMap: { value: null as Texture | null },
  /** 同一批投影的原始深度，越靠近太阳越大，用来估计遮挡物有多远 */
  uShadowRaw: { value: null as Texture | null },
  uShadowMat: { value: Array.from({ length: CASCADES }, () => new Matrix4()) },
  /** 各级联每纹素的世界尺寸（米） */
  uShadowTexel: { value: new Vector4(1, 1, 1, 1) },
  /** 各级联深度对米的变化率，朝太阳为正；未反转深度时为负 */
  uShadowSpan: { value: new Vector4(1, 1, 1, 1) },
  uShadowOn: { value: 1 },
  /** 日轮视半径的正切，决定半影随距离变宽的快慢。0 为固定宽度 */
  uShadowSoft: { value: 0 },
  /** 随机旋转所用的帧号。没有跨帧抗锯齿时恒为 0，免得噪声跳动 */
  uFrame: { value: 0 },
  uLight: { value: Array.from({ length: MAX_LIGHTS }, () => new Vector4(0, -1e4, 0, 1)) },
  uLightCol: { value: Array.from({ length: MAX_LIGHTS }, () => new Color(0, 0, 0)) },
  /** 方阵里无数火炬的亮度 */
  uTorch: { value: 0 },
  uWind: { value: new Vector2(0.8, 0.25) },
  uRes: { value: new Vector2(1, 1) },
} satisfies Record<string, IUniform>

export const NOISE = /* glsl */ `
float hash11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 hash22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float hash13(vec3 p3){ p3=fract(p3*.1031); p3+=dot(p3,p3.zyx+31.32); return fract((p3.x+p3.y)*p3.z); }
/** 逐帧错开的交错梯度噪声：相邻像素与相邻帧都均匀铺开，适合交给跨帧累积去平均 */
float dither(vec2 p, float f){ p+=5.588238*f; return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash12(i),hash12(i+vec2(1,0)),f.x),mix(hash12(i+vec2(0,1)),hash12(i+vec2(1,1)),f.x),f.y); }
float vnoise3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(hash13(i),hash13(i+vec3(1,0,0)),f.x),mix(hash13(i+vec3(0,1,0)),hash13(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash13(i+vec3(0,0,1)),hash13(i+vec3(1,0,1)),f.x),mix(hash13(i+vec3(0,1,1)),hash13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vnoise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+17.3; a*=.5; } return s; }
float fbm3(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise3(p); p=p*2.03+11.7; a*=.5; } return s; }
`

/**
 * 火焰与火星不写深度，跨帧累积找不到它们的去向。混合时在透明度通道里留下大于一的记号，累积时多取当前帧：
 * 片元的透明度直接累加；grow 是每盖一层放大的倍数，给透明度恒为零的火星用。
 */
export const flux = (grow = 1) => ({ blendEquationAlpha: AddEquation, blendSrcAlpha: OneFactor, blendDstAlpha: ConstantAlphaFactor, blendAlpha: grow }) as const
