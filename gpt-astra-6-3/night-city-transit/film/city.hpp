#pragma once
#include <simd/simd.h>
#include <cmath>
#include <vector>
#include <random>
#include <cstdint>

using V = simd_float3;
using F4 = simd_float4;
using Color = uint32_t;
constexpr float pi=3.14159265358979323846f;
struct Rand {
    std::mt19937 gen;
    explicit Rand(unsigned seed):gen(seed){}
    float f(float a=0,float b=1){return a+(b-a)*float(gen()>>8)/16777216.f;}
    int i(int a,int b){return a+gen()%(b-a+1);}
    bool chance(float p){return f()<p;}
};
enum Mat { Metal=0, Glass=1, Housing=2, Concrete=3, Neon=4, Screen=5, Road=6, Trim=7, BlackGlass=8, Grille=9, Solid=10, Water=11, Asphalt=12, Leaf=13 };
// Axes are half lengths. Front is local +Z.
struct Object {F4 pos, x, y, z;};
struct Lamp { F4 pos, rgb; };
struct City {
    std::vector<Object> objects;
    std::vector<Lamp> lamps;
    void axes(V p,V x,V y,V z,Color c,Mat m=Metal,float power=1,int id=0){
        objects.push_back({{p.x,p.y,p.z,float(c)},{x.x,x.y,x.z,float(m)},{y.x,y.y,y.z,power},{z.x,z.y,z.z,float(id)}});
    }
    void box(V p,V size,Color color,Mat mat=Metal,float power=1,int id=0,float yaw=0){
        float a=cosf(yaw)*.5f,b=sinf(yaw)*.5f;
        axes(p,V{a,0,-b}*size.x,V{0,.5f,0}*size.y,V{b,0,a}*size.z,color,mat,power,id);
    }
    void beam(V a,V b,float width,float depth,Color color,Mat mat=Metal,float power=1){
        V d=(b-a)*.5f;
        if(simd_length_squared(d)<1e-9f)return;
        V x=simd_normalize(simd_cross(d,fabsf(d.z)<simd_length(d)*.98f?V{0,0,1}:V{1,0,0}));
        axes((a+b)*.5f,x*(width*.5f),d,simd_normalize(simd_cross(x,d))*(depth*.5f),color,mat,power);
    }
    void glow(V p,float radius,Color color,float power=1){
        lamps.push_back({{p.x,p.y,p.z,radius},{((color>>16)&255)/255.f,((color>>8)&255)/255.f,(color&255)/255.f,power}});
    }
};
void skyline(City&,int shot);
void transit(City&,int shot);
void traffic(City&,int shot,float seconds);
