"""Fetch the approved ElevenLabs takes and cache their timestamps."""
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
import urllib.error
import urllib.request

MODEL = "eleven_v4"
VOICE_ID = "eXpIbVcVbLo8ZJQDlDnl"
CACHE = Path("assets/narration")
CACHE.mkdir(exist_ok=True)
key = os.environ.get("ELEVENLABS_API_KEY")
if not key:
    key = subprocess.check_output(
        ["security", "find-generic-password", "-s", "kujo-videoops-elevenlabs",
         "-a", "videoops", "-w"], stderr=subprocess.DEVNULL, text=True
    ).strip()


def request(path, payload=None):
    req = urllib.request.Request(
        "https://api.elevenlabs.io/v1/" + path,
        data=payload, headers={"xi-api-key": key, "Content-Type": "application/json"},
    )
    return urllib.request.urlopen(req, timeout=90)


def main():
    with request("user/subscription") as response:
        tier = json.load(response)["tier"]
    if not tier or tier in {"free", "unknown"}:
        raise SystemExit("A commercial ElevenLabs subscription is required for this film.")
    for scene in json.loads(Path("timeline.json").read_text()):
        if not scene["voice"]:
            continue
        cue = scene["chapter"]
        audio_path = CACHE / f"{cue}.mp3"
        receipt = CACHE / f"{cue}.json"
        pending = CACHE / f"{cue}.pending"
        payload = json.dumps({
            "text": scene["voice"], "model_id": MODEL,
            "voice_settings": {"stability": 0.5, "similarity_boost": 0.75},
        }, sort_keys=True).encode()
        signature = hashlib.sha256(payload).hexdigest()
        if receipt.exists() and audio_path.exists():
            record = json.loads(receipt.read_text())
            if record["request_sha256"] == signature and record["audio_sha256"] == hashlib.sha256(audio_path.read_bytes()).hexdigest():
                continue
        if pending.exists():
            raise SystemExit(f"Uncertain request for {cue}. Check provider history before retrying.")
        pending.write_text(signature + "\n")
        with request(f"text-to-speech/{VOICE_ID}/with-timestamps?output_format=mp3_44100_128", payload) as response:
            result = json.load(response)
        audio = base64.b64decode(result["audio_base64"], validate=True)
        alignment = result.get("alignment") or result["normalized_alignment"]
        if len(audio) < 1000 or not alignment["characters"]:
            raise SystemExit(f"Incomplete narration for {cue}.")
        audio_path.write_bytes(audio)
        receipt.write_text(json.dumps({
            "provider": "ElevenLabs", "model": MODEL, "voice": "Siren", "voice_id": VOICE_ID,
            "commercial_tier_verified": True, "request_sha256": signature,
            "audio_sha256": hashlib.sha256(audio).hexdigest(), "alignment": alignment,
        }, separators=(",", ":")) + "\n")
        pending.unlink()
        print(f"{cue}: Eleven v4 take received", flush=True)


if __name__ == "__main__":
    try:
        main()
    except urllib.error.HTTPError as error:
        raise SystemExit(f"ElevenLabs returned HTTP {error.code}. Check the account and request history before retrying.")
