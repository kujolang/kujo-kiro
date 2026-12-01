# Kujo Kiro walkthrough

[Watch the walkthrough](delivery/kujo-kiro-walkthrough.mp4) · [Captions](delivery/kujo-kiro-walkthrough.srt)

Follow a completed Kiro task through local verification, a stale receipt, a failed check, and a passing rerun. Then see Kiro delegate an evidence lookup and inspect separate Workcell, WebOps, and ShipCheck runs.

## Chapters

| Time | What you see |
| --- | --- |
| 00:00 | Kujo and Kiro bumper |
| 00:04 | Install in a workspace and discover the server in Kiro CLI |
| 00:16 | Trace a pricing requirement to its design and task |
| 00:31 | Run Kujo Eval and retrieve the receipt from signed-in Kiro CLI |
| 00:48 | Change the artifact and spec, see stale evidence, fail and rerun the check |
| 01:07 | Delegate a receipt lookup to a named Kiro reviewer |
| 01:22 | Inspect an isolated Workcell run and a WebOps fixture held at approval |
| 01:36 | Read a ShipCheck gate and its warnings |
| 01:46 | Kujo and Kiro bumper |

## Reproduce the pricing check

Install Kujo 1.10.0 and the pinned Eval checkout documented in the [spec guide](../../docs/specs.md). From the Kujo Kiro root, run:

```sh
node scripts/demo.mjs "$(command -v kujo)" /absolute/path/to/eval
```

The script makes a disposable synthetic workspace. It exercises a file-digest check with real Kujo Eval and requires no model. The native verification and delegation segments show edited replays of signed-in Kiro CLI 3.8.0 tool events. The film pairs those earlier recordings with a fresh pricing run. The receipt IDs differ between runs.

See [the evidence notes](evidence/README.md) for the source of each sequence. The demo qualifies the CLI workflow. In the trusted Kiro IDE, server discovery for this fixture still needs verification.

## Edit and render

Install HyperFrames 0.10.2, FFmpeg, and Python 3.10 or later. With this directory as the working directory, change the scene timing or narration in `scripts/build.py`, then rebuild:

```sh
python3 scripts/build.py
npx hyperframes@0.10.2 render . --fps 24 --quality looks \
  --output /tmp/kujo-kiro-picture.mp4
python3 scripts/package.py /tmp/kujo-kiro-picture.mp4
```

The render uses the checked-in mix. To regenerate narration and captions on macOS, run `python3 scripts/audio.py` with the Ava Premium system voice installed. The film uses the Kujo and Kiro marks to identify the two products. See [asset sources](evidence/assets.json).

If the HyperFrames free-space preflight blocks rendering, run the low-disk renderer. It uses Puppeteer Core 25.19.0 and a local copy of Google Chrome. It renders each editable scene, caches still frames in memory, and streams the picture directly to FFmpeg.

```sh
# Set NODE_PATH to the directory that contains puppeteer-core.
node scripts/render-low-disk.cjs /tmp/kujo-kiro-picture.mp4
python3 scripts/package.py /tmp/kujo-kiro-picture.mp4
```
