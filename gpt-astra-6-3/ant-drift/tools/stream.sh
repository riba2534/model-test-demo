set -euo pipefail
mkdir -p public/stream
nice -n 12 ffmpeg -y -hide_banner -loglevel warning -nostdin -hwaccel videotoolbox -i "$1" -c:v h264_videotoolbox -profile:v high -pix_fmt yuv420p -b:v 4600k -maxrate 6300k -g 96 -bf 0 -c:a copy -f hls -hls_time 4 -hls_list_size 0 -hls_segment_type fmp4 -hls_flags independent_segments -hls_playlist_type vod -hls_segment_filename 'public/stream/shot-%03d.m4s' public/stream/film.m3u8
