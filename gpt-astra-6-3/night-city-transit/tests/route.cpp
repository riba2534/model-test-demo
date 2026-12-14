#include "../film/shots.hpp"
#include <cassert>
int main(){
    for(int s=0;s<6;++s){
        City fixed;skyline(fixed,s);transit(fixed,s);coast(fixed,s);
        assert(fixed.objects.size()>=8000 && fixed.lamps.size()<512);
        for(int j=0;j<600;++j){
            float t=j/60.f;
            auto view=camera(s,t,0),reflect=camera(s,t,0,true);
            V p=view.eye.xyz;
            assert(p.y>1 && p.y==-reflect.eye.y && fabsf(simd_length(view.front.xyz)-1)<1e-5f);
            assert(fabsf(simd_dot(view.up.xyz,view.front.xyz))<1e-5f);
            if(j%6!=0)continue;
            for(auto &b:fixed.objects){
                V hw=simd_abs(b.x.xyz)+simd_abs(b.y.xyz)+simd_abs(b.z.xyz);
                V delta=simd_abs(p-b.pos.xyz)-hw;
                assert(simd_reduce_max(delta)>.15f);
            }
            City moving;animate(moving,s,t);traffic(moving,s,t);
            assert(moving.objects.size()<30000 && moving.lamps.size()+fixed.lamps.size()<=512);
            for(auto &b:moving.objects)assert(simd_distance(p,b.pos.xyz)>.9f);
        }
    }
}
