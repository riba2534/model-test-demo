#!/usr/bin/env -S uv run python3
import hashlib
import json
import pathlib
import shutil
import subprocess

root = pathlib.Path(__file__).resolve().parent
out = root / 'dist'
out.mkdir(exist_ok=True)
for asset in (root/'web').iterdir():
    if asset.is_file():
        shutil.copyfile(asset,out/asset.name)
urls={}
for resolution in ['720','1080','4k']:
    video=root/'build'/f'night-city-{resolution}.mp4'
    with video.open('rb') as stream:
        digest=hashlib.file_digest(stream,'sha256').hexdigest()
    cdn='https://img.riba2534.cn/nc-flight-2077/'
    urls[resolution]=cdn+video.stem+'-'+digest[:10]+'.mp4'
(out/'movies.js').write_text('export const movies='+json.dumps(urls,indent=2)+';\n')
for index,t in enumerate((1.85,15.8,22.35,34.3,46,58.5),1):
    subprocess.run(['ffmpeg','-loglevel','error','-threads','2','-filter_threads','2','-y','-ss',str(t),'-i',str(root/'build/night-city-1080.mp4'),'-frames:v','1','-vf','scale=576:324:flags=lanczos','-q:v','2',str(out/f'{index}.jpg')],check=True)
subprocess.run(['cwebp','-quiet','-q','92',str(root/'web/cover.png'),'-o',str(out/'cover.webp')],check=True)
