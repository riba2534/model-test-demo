#pragma once
#include "city.hpp"
#include <algorithm>
struct Uniforms {
    F4 eye, right, up, front, sun, haze, top, key, ambient, shadeCenter, sx, sy, meta;
};
inline F4 pack(V a,float w=0){return {a.x,a.y,a.z,w};}
inline V blend(V a,V b,float t){return a+(b-a)*t;}
inline Uniforms camera(int s,float sec,int lamps,bool mirror=false){
    float u=sec/10.f, roll=0,fov=51;
    V p={},t={},sun,low,high,key,sky,center;
    float fog=.0016,span=630;
    switch(s){
        case 0:
            p=blend(V{-125,26,405},V{70,74,210},u);p.y+=sinf(pi*u)*6;
            t=blend(V{20,128,-220},V{-25,129,-250},u);
            roll=.022*cosf(pi*u); fov=50;
            sun={-.85,.14,-1};low={.317,.145,.203};high={.014,.05,.17};key={1.6,.52,.22};sky={.27,.43,.65};center={0,100,-250};fog=.00118;break;
        case 1:
            p=blend(V{7,22,150},V{2.5,15.5,-85},u);p.x+=sinf(pi*u)*.48;
            t=p+V{-4-15*sinf(pi*u),.9f+3.7f*cosf(2*pi*u),-51};
            roll=-.035*sinf(pi*u); fov=62;
            sun={-.38,.82,-1};low={.024,.18,.25};high={.009,.052,.102};key={.25,.88,1.12};sky={.2,.34,.48};center={0,50,-30};fog=.0043;span=300;break;
        case 2:
            p=blend(V{1.6,1.46,46},V{-1,2.7,0},u);p.y-=.32*sinf(pi*u);
            t=p+V{-2.0f*cosf(pi*u),3.6f+1.7f*sinf(pi*u),-18}; fov=63;
            sun={.12,1,-.59};low={.048,.15,.29};high={.02,.014,.13};key={.24,.53,1.1};sky={.18,.24,.46};center={0,30,-20};fog=.014;span=102;break;
        case 3:
            p=blend(V{-200,88,165},V{65,50,100},u);p.y-=12*sinf(pi*u);
            t=blend(V{-36,52,-100},V{10,71,-94},u);roll=.026*sinf(pi*u);fov=53;
            sun={.58,.2,-1};low={.78,.248,.08};high={.095,.086,.18};key={1.9,.88,.32};sky={.46,.41,.52};center={0,80,-100};fog=.00154;span=455;break;
        case 4:
            p=blend(V{145,12,160},V{-35,33,100},u);p.y-=7*sinf(pi*u);
            t=blend(V{-50,44,-6},V{-36,46,0},u);roll=.016*sinf(pi*u); fov=56;
            sun={-1.35,.26,-1};low={.63,.16,.23};high={.024,.04,.145};key={1.45,.47,.35};sky={.46,.33,.56};center={0,85,-83};fog=.0026;span=414;break;
        default:
            float a=-.905f+1.717f*u;
            float radius=263+65*u*u;
            p={radius*sinf(a),205+170*u,radius*cosf(a)};
            t={0,128+160*(u*u*(3-2*u)),0};roll=-.035*sinf(pi*u);fov=62;
            sun={.05,.75,-1};low={.026,.112,.184};high={.008,.018,.053};key={.23,.5,.94};sky={.13,.225,.33};center={0,130,0};fog=.00156;span=575;break;
    }
    V f=simd_normalize(t-p),r=simd_normalize(simd_cross(f,V{0,1,0})),v=simd_cross(r,f);
    r=r*cosf(roll)+v*sinf(roll);v=simd_cross(r,f);
    sun=simd_normalize(sun);
    V x=simd_normalize(simd_cross(V{0,1,0},sun));
    if(mirror){p.y=-p.y;r.y=-r.y;v.y=-v.y;f.y=-f.y;}
    return {pack(p,sec),pack(r,16.f/9),pack(v,tanf(fov*pi/360)),pack(f,float(s)),pack(sun,fog),
        pack(low),pack(high),pack(key),pack(sky),pack(center,span),pack(x),pack(simd_cross(sun,x)),{float(lamps),float(mirror),0,0}};
}
void coast(City&,int);
void animate(City&,int,float);
