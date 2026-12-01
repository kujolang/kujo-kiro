"""Mux the finish, chapter markers, and optional English captions."""
import json
from pathlib import Path
import subprocess as sp
import sys
import tempfile

timeline = json.loads(Path("timeline.json").read_text())
titles = {
    "intro": "Kujo Kiro",
    "install": "Connect the workspace",
    "spec": "Start with a Kiro spec",
    "verify": "Verify the requirement",
    "freshness": "Change the spec and recheck",
    "delegate": "Delegate an evidence review",
    "workcell": "Workcell and WebOps Factory",
    "release": "Check release readiness",
    "outro": "Kujo Kiro",
}
metadata = [";FFMETADATA1", "title=Kujo Kiro | From spec to proof"]
for scene in timeline:
    start = round(scene["start"] * 1000)
    end = round((scene["start"] + scene["duration"]) * 1000)
    metadata.extend(["[CHAPTER]", "TIMEBASE=1/1000", f"START={start}",
                     f"END={end}", f"title={titles[scene['chapter']]}"])

stem = Path("delivery/kujo-kiro-walkthrough")
with tempfile.TemporaryDirectory(prefix="kujo-kiro-chapters-") as directory:
    chapters = Path(directory) / "chapters.txt"
    chapters.write_text("\n".join(metadata) + "\n")
    sp.run(["ffmpeg", "-nostdin", "-hide_banner", "-v", "error", "-y",
            "-i", sys.argv[1], "-i", "assets/master.m4a", "-i", stem.with_suffix(".srt"),
            "-f", "ffmetadata", "-i", chapters,
            "-map", "0:v:0", "-map", "1:a:0", "-map", "2:s:0",
            "-map_metadata", "3", "-map_chapters", "3",
            "-c:v", "copy", "-c:a", "copy", "-c:s", "mov_text",
            "-metadata:s:s:0", "language=eng", "-disposition:s:0", "0",
            "-movflags", "+faststart", stem.with_suffix(".mp4")], check=True)
