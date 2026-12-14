#include "../film/city.hpp"
#include <cassert>
#include <cstring>
#include <iostream>
#include <algorithm>

static bool beacon(const City& city,V p){
    return std::any_of(city.objects.begin(),city.objects.end(),[&](const Object& o){
        return o.x.w==Neon && simd_distance(o.pos.xyz,p)<.02f;
    });
}

int main(){
    for(int i=0;i<6;i++){
        City c, repeat;
        skyline(c,i);
        skyline(repeat,i);
        assert(c.objects.size()==repeat.objects.size());
        assert(!c.objects.empty());
        assert(!memcmp(c.objects.data(),repeat.objects.data(),c.objects.size()*sizeof(Object)));
        int ads=0,lights=0;
        float top=0;
        for(const auto& obj:c.objects){
            for(auto v:{obj.pos,obj.x,obj.y,obj.z})for(int a=0;a<4;a++)assert(std::isfinite(v[a]));
            V x=obj.x.xyz,y=obj.y.xyz,z=obj.z.xyz;
            assert(simd_length(x)>.001f && simd_length(y)>.001f && simd_length(z)>.001f);
            float det=simd_dot(simd_normalize(x),simd_cross(simd_normalize(y),simd_normalize(z)));
            assert(fabsf(det-1)<.0001f);
            if(obj.x.w==Screen){
                ads++;
                assert(obj.z.w>=0 && obj.z.w<=23);
            }
            if(obj.x.w==Neon)lights++;
            // Keep the camera and the moving train clear of the apartment facades.
            if(i==1 || i==2){
                V ext=simd_abs(x)+simd_abs(y)+simd_abs(z);
                auto pos=obj.pos.xyz;
                if(pos.z+ext.z>=-100 && pos.z-ext.z<=158 && pos.y-ext.y<(i==1?23:4))
                    assert(fabsf(pos.x)-ext.x>(i==1?10:3));
            }
            top=std::max(top,obj.pos.y+fabsf(x.y)+fabsf(y.y)+fabsf(z.y));
        }
        std::cout<<i<<" | "<<c.objects.size()<<" objects, "<<lights<<" neon, "
                 <<ads<<" screens, "<<top<<" meters"<<std::endl;
        assert(c.objects.size()>1000 && c.objects.size()<=60000);
        assert(c.lamps.size()<=15);
        assert(lights>400);
        if(i==0||i==5){
            assert(top>410 && top<=495);
            // The same mast must be visible in both skyline shots.
            V origin=i==0?V{0,4,-448}:V{0,0,0};
            assert(beacon(c,origin+V{-48,444.18f,-14}));
        }
        if(i==3){
            // Match the smoke plume positions.
            for(V p:{V{-112,128,-108},V{-94,116,-108},V{52,151,-166},V{72,151,-166}})
                assert(beacon(c,p+V{0,1.78f,3.58f}));
        }
        if(i==1||i==2)assert(ads>10);
    }
}
