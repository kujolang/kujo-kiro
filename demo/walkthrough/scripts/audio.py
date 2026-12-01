"""Synthesize local voice, mix original bed/SFX, and export timed captions."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import subprocess as sp
import tempfile
import textwrap

timeline = json.loads(Path("timeline.json").read_text())
duration = timeline[-1]["start"] + timeline[-1]["duration"]

def ff(*args):
    sp.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *map(str, args)], check=True)

def stamp(seconds):
    ms = round(seconds * 1000)
    return f"{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}"

def length(path):
    return float(sp.check_output(["ffprobe", "-v", "error", "-show_entries",
        "format=duration", "-of", "csv=p=0", path], text=True))

inputs = ["-stream_loop", "-1", "-i", "assets/music-original.wav", "-i", "assets/cmd-sfx-002.mp3"]
filters = [f"[0:a]atrim=end={duration},aresample=48000,volume=0.14,afade=t=in:d=0.45,afade=t=out:st={duration-1.6}:d=1.55[bed]",
           "[1:a]atrim=end=0.36,aresample=48000,volume=0.25,afade=t=out:st=0.23:d=0.12,asplit=2[hit1][hit2]",
           f"[hit2]adelay={round(timeline[-1]['start']*1000)}:all=1[outro]"]
tracks = ["[bed]", "[hit1]", "[outro]"]
captions = []
def read_voice(scene, root):
    name = str(Path(root) / (scene["chapter"] + ".aiff"))
    sp.run(["say", "-v", "Ava (Premium)", "-r", "177", "-o", name, scene["voice"]], check=True)
    return scene, name, length(name)

with tempfile.TemporaryDirectory(prefix="kujo-kiro-vo-") as root:
    with ThreadPoolExecutor(max_workers=3) as pool:
        voices = list(pool.map(lambda scene: read_voice(scene, root), (scene for scene in timeline if scene["voice"])))
    for scene, name, actual in voices:
        lead = .7
        if actual > scene["duration"] - lead - .25:
            raise SystemExit(f"Narration overflow in {scene['chapter']}: {actual:g}s")
        index = len(tracks) - 1
        inputs.extend(["-i", name])
        delay = round((scene["start"]+lead)*1000)
        filters.append(f"[{index}:a]aresample=48000,highpass=f=72,acompressor=threshold=0.09:ratio=2.4:attack=12:release=120:makeup=1.35,volume=1.18,adelay={delay}:all=1[v{index}]")
        tracks.append(f"[v{index}]")
        phrases = textwrap.wrap(scene["voice"], width=71)
        start = scene["start"] + lead
        total = sum(map(len, phrases))
        for phrase in phrases:
            end = start + actual * len(phrase) / total
            captions.append(f"{len(captions)+1}\n{stamp(start)} --> {stamp(end)}\n" + "\n".join(textwrap.wrap(phrase, 43)))
            start = end
    filters.append("".join(tracks) + f"amix=inputs={len(tracks)}:duration=first:normalize=0,alimiter=limit=0.93,aresample=48000[out]")
    ff(*inputs, "-filter_complex", ";".join(filters), "-map", "[out]", "-ac", "2", "-c:a", "aac", "-b:a", "192k", "assets/master-new.m4a")
    Path("assets/master-new.m4a").replace("assets/master.m4a")
Path("delivery/kujo-kiro-walkthrough.srt").write_text("\n\n".join(captions) + "\n")
