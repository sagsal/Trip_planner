#!/bin/bash
# reel.sh <dir with 0.png..N.png> <out.mp4>
set -e
dir=$1; out=$2
n=$(ls "$dir"/*.png | wc -l)
args=(); fl=""; total=0
for i in $(seq 0 $((n-1))); do
  d=3; { [ $i -eq 0 ] || [ $i -eq $((n-1)) ]; } && d=3.5
  args+=(-framerate 30 -loop 1 -t $d -i "$dir/$i.png")
  fr=$(echo "$d*30/1" | bc)
  fl="$fl[$i:v]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=0xF8F6F1,scale=1296:2304,zoompan=z='1+0.06*on/$fr':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1080x1920:fps=30,setsar=1,format=yuv420p,settb=1/30,setpts=N/30/TB[v$i];"
done
last="v0"; acc=3.5
for i in $(seq 1 $((n-1))); do
  d=3; [ $i -eq $((n-1)) ] && d=3.5
  off=$(echo "$acc - 0.5" | bc)
  fl="$fl[$last][v$i]xfade=transition=fade:duration=0.5:offset=$off[x$i];"
  last="x$i"; acc=$(echo "$acc - 0.5 + $d" | bc)
done
ffmpeg -loglevel error -y "${args[@]}" -f lavfi -i anullsrc=r=44100:cl=stereo \
  -filter_complex "${fl%;}" -map "[$last]" -map $n:a -t $acc \
  -c:v libx264 -preset veryfast -crf 20 -pix_fmt yuv420p -r 30 -c:a aac -b:a 128k -movflags +faststart "$out"
echo "$out $(ffprobe -v error -select_streams v -show_entries stream=duration -of csv=p=0 "$out")s"
