"""Verify the final media, evidence pointers, caption timing, and asset hashes."""
import hashlib
import json
from pathlib import Path
import re
import subprocess as sp

delivery = Path("delivery")
video = delivery / "kujo-kiro-walkthrough.mp4"
captions = delivery / "kujo-kiro-walkthrough.srt"
chapters = json.loads(Path("timeline.json").read_text())
expected_seconds = chapters[-1]["start"] + chapters[-1]["duration"]
info = json.loads(sp.check_output([
    "ffprobe", "-v", "error", "-show_streams", "-show_format", "-show_chapters", "-of", "json", video
]))
picture = next(s for s in info["streams"] if s["codec_type"] == "video")
sound = next(s for s in info["streams"] if s["codec_type"] == "audio")
assert tuple(picture[key] for key in ("width", "height", "codec_name", "r_frame_rate")) == (1920, 1080, "h264", "24/1")
assert sound["codec_name"] == "aac" and sound["channels"] == 2
assert abs(float(info["format"]["duration"]) - expected_seconds) < 0.1
for stream in (picture, sound):
    assert abs(float(stream["duration"]) - expected_seconds) < 0.1
assert len(info["chapters"]) == len(chapters)
assert any(s["codec_type"] == "subtitle" and s["tags"].get("language") == "eng" for s in info["streams"])
sp.run(["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", video, "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-"], check=True)

for asset in json.loads(Path("evidence/assets.json").read_text()):
    assert hashlib.sha256((Path("assets") / asset["file"]).read_bytes()).hexdigest() == asset["sha256"]
for scene in chapters:
    if not scene["voice"]:
        continue
    take = Path("assets/narration") / scene["chapter"]
    record = json.loads(take.with_suffix(".json").read_text())
    assert (record["provider"], record["model"], record["voice"]) == ("ElevenLabs", "eleven_v4", "Siren")
    assert record["commercial_tier_verified"]
    assert "".join(record["alignment"]["characters"]).strip() == scene["voice"]
    if re.search(r"\bKiro\b", scene["voice"]):
        assert record["pronunciation"] == {"Kiro": "/ˈkɪɹoʊ/"}
    assert hashlib.sha256(take.with_suffix(".mp3").read_bytes()).hexdigest() == record["audio_sha256"]
pricing = json.loads(Path("evidence/pricing-demo-run.json").read_text())
assert [receipt["record"]["requirements"][0]["results"]["1.1"] for receipt in pricing["receipts"]] == ["passed", "failed", "passed"]
evidence = json.loads(Path("evidence/walkthrough.json").read_text())
native = evidence["signed_in_kiro"]
assert native["host_response_matches_local_receipt"] and native["events"][1]["input"]["id"] == native["receipt_id"]
assert evidence["delegation"]["receipt_id"] == native["receipt_id"]

def seconds(stamp):
    hours, minutes, tail = stamp.split(":")
    return int(hours) * 3600 + int(minutes) * 60 + float(tail.replace(",", "."))

end = 0
cues = re.findall(r"(\d\d:\d\d:\d\d,\d{3}) --> (\d\d:\d\d:\d\d,\d{3})", captions.read_text())
assert cues
for start_stamp, end_stamp in cues:
    start, new_end = seconds(start_stamp), seconds(end_stamp)
    assert end <= start < new_end <= expected_seconds
    end = new_end
print(f"{picture['width']}x{picture['height']} H.264 24 fps, stereo AAC, {expected_seconds:.1f}s, {len(cues)} caption cues; full decode and evidence checks passed.")
