CXX = clang++
CXXFLAGS = -O3 -std=c++17 -Wall -Wextra
SOURCES = film/render.mm film/locations.cpp film/skyline.cpp film/transit.cpp
LIBS = -framework AppKit -framework Metal -framework MetalKit
build/render: $(SOURCES) film/signs.hpp film/shots.hpp film/city.hpp
	mkdir -p build
	$(CXX) $(CXXFLAGS) -fobjc-arc $(SOURCES) $(LIBS) -o $@

.PHONY: test movie
test: build/render
	$(CXX) $(CXXFLAGS) tests/geometry.cpp -o build/geometry && build/geometry
	$(CXX) $(CXXFLAGS) tests/skyline.cpp film/skyline.cpp -o build/skyline && build/skyline
	$(CXX) $(CXXFLAGS) tests/transit.cpp film/transit.cpp -o build/transit && build/transit
	$(CXX) $(CXXFLAGS) tests/route.cpp film/*.cpp -o build/route && build/route

build/master.wav: score/midnight.py
	nice -n 12 uv run score/midnight.py $@

COLOR = setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709
FF = nice -n 12 ffmpeg -hide_banner -loglevel error -y -threads 3 -filter_threads 3
AVC = -c:v h264_videotoolbox -profile:v high -g 60 -movflags faststart

build/night-city-4k.mp4: build/render build/master.wav film/city.metal film/ads.png
	MOTION_SAMPLES=3 nice -n 12 build/render 3840 4 60 0 3600 1 | $(FF) -f rawvideo -pix_fmt bgra -s 3840x2160 -framerate 60 -i - -i build/master.wav -vf 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,$(COLOR)' $(AVC) -level:v 5.2 -b:v 52M -c:a aac -b:a 224k -f mp4 $@.part
	test "$$(ffprobe -v error -select_streams v:0 -show_entries stream=nb_frames -of csv=p=0 $@.part)" = 3600
	mv $@.part $@

build/night-city-1080.mp4: build/night-city-4k.mp4
	$(FF) -hwaccel videotoolbox -i $< -vf 'scale=1920:1080:flags=lanczos,format=yuv420p,$(COLOR)' $(AVC) -b:v 12M -c:a copy $@

build/night-city-720.mp4: build/night-city-4k.mp4
	$(FF) -hwaccel videotoolbox -i $< -vf 'fps=30,scale=1280:720:flags=lanczos,format=yuv420p,$(COLOR)' $(AVC) -b:v 4M -c:a copy $@

movie: build/night-city-4k.mp4 build/night-city-1080.mp4 build/night-city-720.mp4
