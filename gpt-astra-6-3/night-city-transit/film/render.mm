#import <Metal/Metal.h>
#import <MetalKit/MetalKit.h>
#define pi cityPi
#include "shots.hpp"
#undef pi
#include "signs.hpp"
#include <chrono>
#include <iostream>
using Tex=id<MTLTexture>;
using Pipe=id<MTLRenderPipelineState>;
using Encoder=id<MTLRenderCommandEncoder>;
using Buffer=id<MTLBuffer>;
using Clock=std::chrono::steady_clock;
constexpr MTLPixelFormat rgba=MTLPixelFormatRGBA16Float,depth=MTLPixelFormatDepth32Float,raw=MTLPixelFormatBGRA8Unorm;
static void fail(NSError *e){ NSLog(@"%@",e); exit(1); }
struct Film {
    id<MTLDevice> gpu=MTLCreateSystemDefaultDevice();
    id<MTLCommandQueue> queue=[gpu newCommandQueue];
    id<MTLLibrary> lib;
    id<MTLDepthStencilState> normalZ,shadowZ;
    Pipe model,sky,shadow,glow,grade,reflectModel,reflectSky;
    Tex light,reflect,reflectZ,main,mainZ,multi,multiZ,bloom[6],result,previous,ads,signs;
    Buffer pixel;
    int w,h,samples;
    City base;
    Buffer blocks,lamps;
    int shot=-1;
    Pipe shader(NSString *v,NSString *f,MTLPixelFormat format=rgba,bool z=true,int count=1){
        auto d=[MTLRenderPipelineDescriptor new];d.vertexFunction=[lib newFunctionWithName:v];
        if(f)d.fragmentFunction=[lib newFunctionWithName:f];
        d.colorAttachments[0].pixelFormat=format;
        if(z)d.depthAttachmentPixelFormat=depth;
        d.rasterSampleCount=count;
        NSError *e=nil;auto p=[gpu newRenderPipelineStateWithDescriptor:d error:&e];if(!p)fail(e);
        return p;
    }
    Tex texture(int x,int y,MTLPixelFormat format=rgba,int count=1){
        auto d=[MTLTextureDescriptor texture2DDescriptorWithPixelFormat:format width:x height:y mipmapped:NO];
        d.storageMode=MTLStorageModePrivate;
        d.usage=MTLTextureUsageRenderTarget|MTLTextureUsageShaderRead;
        if(count>1){d.textureType=MTLTextureType2DMultisample;d.sampleCount=count;d.storageMode=MTLStorageModeMemoryless;d.usage=MTLTextureUsageRenderTarget;}
        return [gpu newTextureWithDescriptor:d];
    }
    Tex image(NSString *path){
        auto loader=[[MTKTextureLoader alloc] initWithDevice:gpu];NSError *e=nil;
        auto t=[loader newTextureWithContentsOfURL:[NSURL fileURLWithPath:path] options:@{MTKTextureLoaderOptionGenerateMipmaps:@YES, MTKTextureLoaderOptionSRGB:@YES} error:&e];
        if(!t)fail(e);return t;
    }
    Film(int width,int ms):w(width),h(width*9/16),samples(ms){
        NSError *e=nil;
        auto source=[NSString stringWithContentsOfFile:@"film/city.metal" encoding:NSUTF8StringEncoding error:&e];
        if(!source)fail(e);
        lib=[gpu newLibraryWithSource:source options:nil error:&e];if(!lib)fail(e);
        MTLDepthStencilDescriptor *d=[MTLDepthStencilDescriptor new];
        d.depthCompareFunction=MTLCompareFunctionGreater;d.depthWriteEnabled=YES;
        normalZ=[gpu newDepthStencilStateWithDescriptor:d];
        d.depthCompareFunction=MTLCompareFunctionLess;
        shadowZ=[gpu newDepthStencilStateWithDescriptor:d];
        model=shader(@"model",@"surface",rgba,true,ms);
        sky=shader(@"screenQuad",@"sky",rgba,true,ms);
        reflectModel=shader(@"model",@"surface");
        reflectSky=shader(@"screenQuad",@"sky");
        shadow=shader(@"occluder",nil,MTLPixelFormatInvalid);
        glow=shader(@"screenQuad",@"reduceLight",rgba,false);
        grade=shader(@"screenQuad",@"grade",raw,false);
        light=texture(4096,4096,depth); reflect=texture(w/2,h/2);reflectZ=texture(w/2,h/2,depth);
        main=texture(w,h);mainZ=texture(w,h,depth);
        if(ms>1){multi=texture(w,h,rgba,ms);multiZ=texture(w,h,depth,ms);}
        result=texture(w,h,raw);previous=texture(w,h,raw);
        for(int b=0;b<6;++b)bloom[b]=texture(w>>(b+1),h>>(b+1));
        signAtlas(@"build/signs.png");ads=image(@"film/ads.png");signs=image(@"build/signs.png");
        pixel=[gpu newBufferWithLength:w*h*4 options:MTLResourceStorageModeShared];
    }
    void assemble(int s,float sec,int tap,bool last){
        if(shot!=s){
            base={};shot=s;skyline(base,s);transit(base,s);coast(base,s);
            size_t cap=base.objects.size()+30000;
            blocks=[gpu newBufferWithLength:sizeof(Object)*cap options:MTLResourceStorageModeShared];
            lamps=[gpu newBufferWithLength:sizeof(Lamp)*512 options:MTLResourceStorageModeShared];
            memcpy(blocks.contents,base.objects.data(),sizeof(Object)*base.objects.size());
            fprintf(stderr,"Shot %d / %zu solids / %zu local lights\n",s,base.objects.size(),base.lamps.size());
        }
        City moves;traffic(moves,s,sec);animate(moves,s,sec);
        moves.box({0,-.2f,0},{4900,.4f,4900},0x424756,(s==0||s==4)?Water:Asphalt);
        if(moves.objects.size()>30000 || base.lamps.size()+moves.lamps.size()>512)abort();
        memcpy((Object*)blocks.contents+base.objects.size(),moves.objects.data(),sizeof(Object)*moves.objects.size());
        if(!base.lamps.empty())memcpy(lamps.contents,base.lamps.data(),base.lamps.size()*sizeof(Lamp));
        if(!moves.lamps.empty())memcpy((Lamp*)lamps.contents+base.lamps.size(),moves.lamps.data(),moves.lamps.size()*sizeof(Lamp));
        size_t count=base.objects.size()+moves.objects.size(),nLights=base.lamps.size()+moves.lamps.size();
        auto cmd=[queue commandBuffer];
        if(tap)std::swap(previous,result);
        auto start=[&](Tex target,Tex z,Tex colorResolve=nil,Tex depthResolve=nil,bool lighting=false){
            auto r=[MTLRenderPassDescriptor renderPassDescriptor];
            if(target){
                auto a=r.colorAttachments[0];a.texture=target;
                a.loadAction=MTLLoadActionDontCare;a.storeAction=colorResolve?MTLStoreActionMultisampleResolve:MTLStoreActionStore;
                if(colorResolve)a.resolveTexture=colorResolve;
            }
            if(z){
                auto a=r.depthAttachment;a.texture=z;a.loadAction=MTLLoadActionClear;
                a.clearDepth=lighting?1.:0.;a.storeAction=depthResolve?MTLStoreActionMultisampleResolve:MTLStoreActionStore;
                if(depthResolve){a.resolveTexture=depthResolve;a.depthResolveFilter=MTLMultisampleDepthResolveFilterMax;}
            }
            return [cmd renderCommandEncoderWithDescriptor:r];
        };
        auto u=camera(s,sec,nLights);
        Encoder enc=start(nil,light,nil,nil,true);
        [enc setRenderPipelineState:shadow];[enc setDepthStencilState:shadowZ];
        [enc setVertexBytes:&u length:sizeof(u) atIndex:0];[enc setVertexBuffer:blocks offset:0 atIndex:1];
        [enc drawPrimitives:MTLPrimitiveTypeTriangle vertexStart:0 vertexCount:36 instanceCount:count-1];[enc endEncoding];
        for(int m=1;m>=0;m--){
            auto cameraData=camera(s,sec,nLights,m);
            enc=m?start(reflect,reflectZ):samples==1?start(main,mainZ):start(multi,multiZ,main,mainZ);
            [enc setDepthStencilState:normalZ];
            [enc setVertexBytes:&cameraData length:sizeof(cameraData) atIndex:0];
            [enc setFragmentBytes:&cameraData length:sizeof(cameraData) atIndex:0];
            [enc setRenderPipelineState:m?reflectModel:model];
            [enc setVertexBuffer:blocks offset:0 atIndex:1];[enc setFragmentBuffer:lamps offset:0 atIndex:1];
            [enc setFragmentTexture:light atIndex:0];[enc setFragmentTexture:ads atIndex:1];
            [enc setFragmentTexture:signs atIndex:2];[enc setFragmentTexture:m?ads:reflect atIndex:3];
            [enc setFrontFacingWinding:m?MTLWindingClockwise:MTLWindingCounterClockwise];
            [enc setCullMode:MTLCullModeBack];
            [enc drawPrimitives:MTLPrimitiveTypeTriangle vertexStart:0 vertexCount:36 instanceCount:count-m];
            [enc setCullMode:MTLCullModeNone];[enc setRenderPipelineState:m?reflectSky:sky];
            [enc drawPrimitives:MTLPrimitiveTypeTriangle vertexStart:0 vertexCount:3];[enc endEncoding];
        }
        for(int b=0;b<6;++b){
            enc=start(bloom[b],nil);[enc setRenderPipelineState:glow];
            [enc setFragmentTexture:b?bloom[b-1]:main atIndex:0];
            [enc drawPrimitives:MTLPrimitiveTypeTriangle vertexStart:0 vertexCount:3];[enc endEncoding];
        }
        u.meta.z=1.f/(tap+1);
        enc=start(result,nil);[enc setRenderPipelineState:grade];
        [enc setFragmentTexture:main atIndex:0];[enc setFragmentTexture:mainZ atIndex:7];[enc setFragmentTexture:previous atIndex:8];
        for(int b=0;b<6;++b)[enc setFragmentTexture:bloom[b] atIndex:b+1];
        [enc setFragmentBytes:&u length:sizeof(u) atIndex:0];
        [enc drawPrimitives:MTLPrimitiveTypeTriangle vertexStart:0 vertexCount:3];[enc endEncoding];
        if(last){
            auto blit=[cmd blitCommandEncoder];
            [blit copyFromTexture:result sourceSlice:0 sourceLevel:0 sourceOrigin:MTLOriginMake(0,0,0) sourceSize:MTLSizeMake(w,h,1) toBuffer:pixel destinationOffset:0 destinationBytesPerRow:w*4 destinationBytesPerImage:w*h*4];
            [blit endEncoding];
        }
        [cmd commit];[cmd waitUntilCompleted];if(cmd.error)fail(cmd.error);
    }
};
int main(int argc,const char** argv){
    if(argc!=7){fprintf(stderr,"usage: render width msaa fps start_frame end_frame stride\n");return 1;}
    @autoreleasepool{
        int w=atoi(argv[1]),ms=atoi(argv[2]),fps=atoi(argv[3]),from=atoi(argv[4]),to=atoi(argv[5]),step=atoi(argv[6]);
        if(w<128||w%16||fps<1||from<0||to>fps*60||step<1)return 2;
        Film engine(w,ms);
        const int shutter=getenv("MOTION_SAMPLES")?std::clamp(atoi(getenv("MOTION_SAMPLES")),1,6):1;
        auto start=Clock::now();
        for(int frame=from;frame<to;frame+=step)@autoreleasepool{
            int scene=frame/(10*fps);
            for(int tap=0;tap<shutter;++tap){
                float dt=.5f*(tap+.5f)/shutter;
                engine.assemble(scene,((frame%(10*fps))+dt)/fps,tap,tap+1==shutter);
            }
            size_t bytes=engine.w*engine.h*4;
            if(fwrite(engine.pixel.contents,1,bytes,stdout)!=bytes)return 3;
            if((frame-from)%120==0||frame+step>=to)fprintf(stderr,"%d / %d, %.2fs\n",frame,to,std::chrono::duration<double>(Clock::now()-start).count());
        }
    }
}
