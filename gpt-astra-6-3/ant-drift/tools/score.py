#!/usr/bin/env -S uv run python3
# /// script
# dependencies = ["numpy","scipy"]
# ///
"""Render an original stereo score in short voice buffers. Run from the repo root."""
import sys
import numpy as np
import scipy.signal as sig
import scipy.io.wavfile as wav
rng=np.random.default_rng(8473)
rate=32000
n=round(8525/24*rate)
score=np.zeros((n,2), np.float32)
pi=np.pi
def clock(d):
    return np.arange(round(rate*d),dtype=np.float32)/rate
def send(start, voice, pan=0):
    i=round(start*rate)
    if i>=n: return
    size=min(n-i,len(voice))
    score[i:i+size,0]+=voice[:size]*np.sqrt(1-pan)
    score[i:i+size,1]+=voice[:size]*np.sqrt(1+pan)
def note(t,key,d,vol,pan,kind):
    x=clock(d)
    hz=440*2**((key-69)/12)
    w=2*pi*x*hz
    tail=np.clip((d-x)/.55,0,1)**1.5
    if kind=='felt':
        # Detuned strings and a much shorter struck transient
        y=sum(g*np.sin(w*h*(1+.00021*h))*np.exp(-x*h*.62) for h,g in [(1,1),(2,.45),(3,.26),(4,.075),(6,.06),(9,.03)])
        y+=.37*np.sin(w*.998)*np.exp(-x*.75)
        env=(1-np.exp(-x*135))*tail
    elif kind=='glass':
        y=np.sin(w)+.24*np.sin(2.002*w)+.11*np.sin(4.149*w)
        env=(1-np.exp(-x*8))*np.exp(-x*.85)*tail
    elif kind=='bow':
        w=w+.29*np.sin(2*pi*4.1*x)*np.sin(x*.9)+.18*np.cos(2*pi*2.4*x)
        y=sum(np.sin(w*h+rng.random()*pi*2)/(h**1.18) for h in range(1,11))
        env=np.sin(pi*x/d)**1.4*(.81+.1*np.sin(2.53*x)+.09*np.sin(7.51*x))
    else:
        w=w+.18*np.sin(x*3.5)
        y=np.sin(w)+.33*np.sin(w*2)+.19*np.sin(w*3)+.34*np.sin(w*1.0032)
        env=np.sin(pi*x/d)**1.3
    send(t,vol*env*y,pan)
def air(t,d,f1,f2,vol,pan=0,fast=False):
    x=clock(d)
    y=sig.sosfilt(sig.butter(3,[f1,f2],fs=rate,btype='bandpass',output='sos'),rng.normal(0,1,len(x))).astype(np.float32)
    env=(1-np.exp(-x*90))*np.exp(-x*6/d) if fast else np.sin(pi*x/d)**2
    send(t,vol*y/np.std(y)*env,pan)
def impact(t,v):
    x=clock(6)
    send(t,v*np.sin(2*pi*(39*x-16*np.exp(-x*6)))*np.exp(-x*1.1)*(1-np.exp(-55*x)))
    air(t,6,36,145,v*.36,fast=True)
# D minor, fourths gradually opening into D major
changes=[(38,45,53,57,64),(34,41,50,57,62),(29,41,48,57,60),(36,43,52,55,62),
         (31,38,53,58,62),(34,41,53,60,65),(33,45,52,57,62),(33,40,52,55,61),
         (38,45,54,57,64),(31,43,50,59,62)]
motifs=[[74,69,65,64],[69,74,77,72],[65,69,72,76],[67,72,74,79],[70,69,67,62],[65,70,74,77],[64,69,74,76],[64,67,73,69],[74,69,66,64],[67,71,74,78]]
movements=[
 (0,52,[0,1,2,3,4,6,0],.72),
 (52,110,[1,2,3,6,4,5,7,0],.7),
 (110,170,[2,3,0,1,4,3,6,7,0],.97),
 (170,232,[0,4,7,0,1,4,7,6,7,6,0],1.03),
 (232,295,[1,2,3,4,5,2,6,7],.82),
 (295,355,[0,1,2,3,9,8,9,8],.98)]
for section,(a,b,seq,gain) in enumerate(movements):
    length=(b-a)/len(seq)
    for i,ch in enumerate(seq):
        t=a+i*length
        if t>346:continue
        for j,k in enumerate(changes[ch]):
            note(t+.05*j,k,length*1.44,gain*[.114,.054,.058,.045,.029][j],(-1)**j*.45,'pad')
        if section in (2,3,4,5) or i in (3,4,5):
            note(t,changes[ch][2]-12,length*1.12,gain*.064,-.21,'bow')
            note(t+length*.08,changes[ch][3],length*.85,gain*.042,.35,'bow')
        if section!=3:
            for j in range(4):
                if (i+section+j)%5==0 or (i%3==2 and j>1):continue
                k=motifs[ch][j]
                note(t+length*[.09,.335,.49,.69][j],k,5.2,gain*[.093,.057,.043,.05][j],rng.uniform(-.42,.42),'felt')
                if section==4 or (j==0 and i%3==0):note(t+length*.125*(j+1),k+12,5.4,.019,.6,'glass')
        if section in (2,3) or (section==5 and i<5):
            for j in range(8):
                vol=.053 if section==3 else .027
                note(t+length*j/8,changes[ch][j%2],1.35,vol,.08,'felt')
                if j%4==0:impact(t+length*j/8,.115 if section==3 else .05)
        for side in [-.8,.8]:
            air(t,1.61*length,100,650,.013*gain,side)
            air(t+1,1.3*length,420,3450,.007*gain,side)
    if a: air(a-4,6,180,3300,.034,-.12)
    impact(a,.128)
for t in [169,178,188,195,203,211,220]:
    air(t,10,65,475,.065,.42)
    air(t+.3,9,1600,5100,.021,-.45)
    impact(t+.5,.24)
for t in [12,29,63,86,131,151,254,280,322,344]:
    for j,k in enumerate([86,93,98]):
        note(t+.15*j,k,3.5,.018,.2*j,'glass')
for t in np.arange(1.0,332,.45):
    if rng.random()<.55:
        air(t,.11,730,2600,.009,rng.uniform(-.6,.6),True)
for j,k in enumerate([38,45,54,62,66,69,76,81]):
    note(344.4+.39*j,k,9,.08-j*.005,(-1)**j*.46,'felt' if j>=4 else 'pad')
# Stereo diffuse tail
for side in range(2):
    x=clock(3.8)
    ir=rng.normal(0,1,len(x))*np.exp(-x*1.95)*np.minimum(x*16,1)
    ir=sig.sosfilt(sig.butter(2,3900,fs=rate,output='sos'),ir)
    ir=(ir/np.linalg.norm(ir)).astype(np.float32)
    score[:,side]+=.27*sig.oaconvolve(score[:,side],ir)[:n]
score*=np.clip(np.arange(n)[:,None]/rate,0,1).astype('f')
score[-rate*4:]*=np.linspace(1,0,rate*4)[:,None]
out=np.tanh(score*1.32)*.94
print('Peak',np.max(np.abs(out)),'RMS',np.mean(out*out)**.5)
wav.write(sys.argv[1],rate,(out*32767).astype('int16'))
