#pragma once
#import <AppKit/AppKit.h>
static NSColor *ink(unsigned c){
    return [NSColor colorWithSRGBRed:((c>>16)&255)/255. green:((c>>8)&255)/255. blue:(c&255)/255. alpha:1];
}
static void signAtlas(NSString *path){
    auto bitmap=[[NSBitmapImageRep alloc] initWithBitmapDataPlanes:nullptr pixelsWide:4096 pixelsHigh:4096 bitsPerSample:8 samplesPerPixel:4 hasAlpha:YES isPlanar:NO colorSpaceName:NSDeviceRGBColorSpace bytesPerRow:0 bitsPerPixel:0];
    [NSGraphicsContext saveGraphicsState];
    [NSGraphicsContext setCurrentContext:[NSGraphicsContext graphicsContextWithBitmapImageRep:bitmap]];
    auto scale=[NSAffineTransform transform];
    [scale scaleBy:2];
    [scale concat];
    NSArray *art=@[@"KAIROS",@"九 龍 電 気",@"AFTER:9",@"超速運送",@"ZERO / G",@"焼 き 鳥",@"NEUROX",@"パルス",
        @"深夜食堂",@"電脳市場",@"夢見商店",@"不夜城",@"未来薬局",@"歌舞音楽",@"極楽温泉",@"新宿横丁"];
    NSArray *sub=@[@"ADVANCED SYSTEMS",@"ELECTRIC  24H",@"COCKTAIL LOUNGE",@"NIGHT CITY   EXPRESS",@"ORBITAL LIFT",@"SUMIBI   IZAKAYA",@"OPTICS    /    GEN. 5",@"PULSE    FM  91.8"];
    unsigned accent[]={0x18eaff,0xff3257,0xff1865,0xffad13,0x24f9e1,0xff5129,0xdaff0c,0xa773ff,
                       0xff2550,0x26faff,0xff7ada,0xffb722,0x13ffce,0xd45eff,0xff4418,0x00ccff};
    for(int j=0;j<16;j++){
        unsigned color=accent[j];
        int x=j%4*512,y=(3-j/4)*512;
        bool bright=j==3||j==6||j==11||j==14;
        auto rect=[=](int a,int b,int w,int h,unsigned c){[ink(c) setFill];NSRectFill(NSMakeRect(x+a,y+b,w,h));};
        auto label=[=](NSString *name,int a,int b,int w,int h,unsigned c,NSString *font){
            auto attrs=@{NSForegroundColorAttributeName:ink(c),NSFontAttributeName:[NSFont fontWithName:font size:124]?:[NSFont boldSystemFontOfSize:124]};
            auto size=[name sizeWithAttributes:attrs];
            [NSGraphicsContext saveGraphicsState];
            auto tr=[NSAffineTransform transform];
            [tr translateXBy:x+a yBy:y+b];
            [tr scaleXBy:w/size.width yBy:h/size.height];[tr concat];
            [name drawAtPoint:NSZeroPoint withAttributes:attrs];
            [NSGraphicsContext restoreGraphicsState];
        };
        unsigned bg=bright?color:0x06091a,fg=bright?0x050818:color;
        rect(0,0,512,512,bg);
        if(j<8){
            rect(14,14,484,7,fg);rect(14,491,484,7,fg);
            label(art[j],23,108,466,361,fg,j%2?@"HiraginoSans-W8":@"Impact");
            label(sub[j],108,42,296,94,bright?0x071426:0xfbede9,@"DINCondensed-Bold");
            for(int i=0;i<4;i++){rect(22+i*17,64,11,51,fg);rect(422+i*17,64,11,51,fg);}
        }else{
            rect(9,6,19,500,fg);rect(484,6,19,500,fg);
            int count=(int)[art[j] length];
            for(int k=0;k<count;++k)label([art[j] substringWithRange:NSMakeRange(k,1)],49,506-(k+1)*500/count,414,498/count,fg,@"HiraginoSans-W8");
        }
    }
    [NSGraphicsContext restoreGraphicsState];
    [[bitmap representationUsingType:NSBitmapImageFileTypePNG properties:@{}]writeToFile:path atomically:YES];
}
