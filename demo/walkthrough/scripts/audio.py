"""Mix cached ElevenLabs narration, original music, and CMD transition sounds."""
import hashlib
import json
from pathlib import Path
import re
import subprocess
import textwrap

TIMELINE = json.loads(Path("timeline.json").read_text())
DURATION = TIMELINE[-1]["start"] + TIMELINE[-1]["duration"]
TAKES = Path("assets/narration")


def stamp(seconds):
    ms = round(seconds * 1000)
    return f"{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}"


def length(path):
    return float(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path
    ], text=True))


def caption_groups(alignment):
    text = "".join(alignment["characters"])
    start_times = alignment["character_start_times_seconds"]
    end_times = alignment["character_end_times_seconds"]
    group = []
    for word in re.finditer(r"\S+", text):
        if group and word.end() - group[0].start() > 70:
            yield text[group[0].start():group[-1].end()], start_times[group[0].start()], end_times[group[-1].end()-1]
            group = []
        group.append(word)
    if group:
        yield text[group[0].start():group[-1].end()], start_times[group[0].start()], end_times[group[-1].end()-1]


def main():
    inputs = ["-stream_loop", "-1", "-t", str(DURATION), "-i", "assets/music-original.wav",
              "-i", "assets/cmd-sfx-002.mp3"]
    cuts = len(TIMELINE)
    filters = [
        f"[0:a]aresample=48000,volume=3.2,afade=t=in:d=0.4,afade=t=out:st={DURATION-1.55}:d=1.5[bed]",
        "[1:a]atrim=end=0.36,aresample=48000,aformat=channel_layouts=stereo,"
        f"afade=t=out:st=0.23:d=0.12,asplit={cuts}" + "".join(f"[hit{i}]" for i in range(cuts)),
    ]
    effects = []
    for i, scene in enumerate(TIMELINE):
        offset = max(0, round((scene["start"] - 0.08) * 1000))
        gain = 0.62 if i in (0, cuts - 1) else 0.27
        filters.append(f"[hit{i}]volume={gain},adelay={offset}:all=1[cut{i}]")
        effects.append(f"[cut{i}]")

    voices = []
    captions = []
    for scene in TIMELINE:
        if not scene["voice"]:
            continue
        cue = scene["chapter"]
        audio = TAKES / f"{cue}.mp3"
        record = json.loads((TAKES / f"{cue}.json").read_text())
        if record["model"] != "eleven_v4" or record["voice"] != "Siren" or not record["commercial_tier_verified"]:
            raise SystemExit(f"Unexpected narration provenance for {cue}.")
        if hashlib.sha256(audio.read_bytes()).hexdigest() != record["audio_sha256"]:
            raise SystemExit(f"Narration checksum mismatch for {cue}.")
        start = scene["start"] + 0.52
        rate = max(1, length(audio) / (scene["duration"] - 0.83))
        if rate > 1.25:
            raise SystemExit(f"Narration exceeds the chapter window for {cue}.")
        index = 2 + len(voices)
        inputs.extend(["-i", str(audio)])
        filters.append(
            f"[{index}:a]aresample=48000,aformat=channel_layouts=stereo,highpass=f=72,"
            f"atempo={rate:.6f},acompressor=threshold=0.10:ratio=2.2:attack=12:release=120:makeup=1.2,"
            f"adelay={round(start * 1000)}:all=1[v{index}]"
        )
        voices.append(f"[v{index}]")
        for text, caption_start, caption_end in caption_groups(record["alignment"]):
            captions.append(f"{len(captions)+1}\n{stamp(start + caption_start / rate)} --> "
                            f"{stamp(start + caption_end / rate)}\n" + "\n".join(textwrap.wrap(text, 43)))
        print(f"{cue}: {rate:.3f}x", flush=True)

    filters.extend([
        "".join(voices) + f"amix=inputs={len(voices)}:normalize=0,apad=whole_dur={DURATION},asplit=2[voice][control]",
        "[bed][control]sidechaincompress=threshold=0.055:ratio=3:attack=35:release=400:mix=0.78[music]",
        "[music][voice]" + "".join(effects) +
        f"amix=inputs={2+len(effects)}:duration=first:normalize=0,volume=1.58,alimiter=limit=0.87:level=0:latency=1[out]",
    ])
    output = Path("assets/master-new.m4a")
    subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", *inputs, "-filter_complex", ";".join(filters),
                    "-map", "[out]", "-t", str(DURATION), "-c:a", "aac", "-b:a", "192k", output], check=True)
    output.replace("assets/master.m4a")
    Path("delivery/kujo-kiro-walkthrough.srt").write_text("\n\n".join(captions) + "\n")


if __name__ == "__main__":
    main()
