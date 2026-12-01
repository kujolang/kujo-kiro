"""Build the editable HyperFrames scenes and timed caption script."""
from html import escape
from pathlib import Path
import json

proof = json.loads(Path("evidence/walkthrough.json").read_text())
demo = json.loads(Path("evidence/pricing-demo-run.json").read_text())
native = proof["signed_in_kiro"]
receipt = native["receipt_id"]
fixture = proof["fixture"]
chapters = [
    ("intro", 4.0, [], ""),
    ("install", 12, [
        ("Terminal · install from the integration checkout", [
            ("$ ./bin/kujo-kiro install --workspace /path/to/project --kujo /path/to/kujo", "command"),
            ("$ kiro-cli mcp list", "command"),
            (proof["mcp_list"], "bright"),
        ]),
    ], "Install Kujo Kiro from the checkout, point it at your project, and open Kiro from that workspace. The Kiro command line lists the Kujo server."),
    ("spec", 15, [
        (".kiro/specs/pricing/requirements.md", [
            (fixture["requirement"].removeprefix("### "), "bright"),
            (fixture["criterion"].replace("1. ", "1.1  ", 1), ""),
        ]),
        ("tasks.md  /  design.md", [
            (fixture["task"].removeprefix("- "), "command"),
            (fixture["task_link"].strip("_"), "muted"),
            (fixture["design"], ""),
        ]),
    ], "Here is a Kiro spec with an acceptance criterion for the published price. A design decision and a completed task both link to criterion one point one. Kujo still reports the implementation as unverified."),
    ("verify", 17, [
        ("Signed-in Kiro CLI " + proof["versions"]["kiro_cli"] + " · recorded MCP events", [
            ("› " + native["events"][0]["tool"], "command"),
            ('  spec: pricing  /  status: ' + native["events"][0]["status"], "muted"),
            ("› " + native["events"][1]["tool"], "command"),
            ("  criterion 1.1: " + native["criteria"]["1.1"].upper(), "focus"),
            ("  " + receipt, "muted"),
        ]),
    ], "From Kiro, call Kujo Spec Verify on pricing. Kujo Eval compares the file with the approved digest. Then call Kujo Evidence with the returned receipt ID. The result from Kiro matches the local receipt."),
    ("freshness", 19, [
        ("Fresh local run · same pricing fixture", [
            ("Completed task       " + demo["scenarios"]["initial"]["status"], ""),
            ("Approved output      " + demo["scenarios"]["passed"]["status"], "command"),
            ("Artifact changed     " + demo["scenarios"]["changed_artifact"]["status"], ""),
            ("Check rerun          " + demo["scenarios"]["failed"]["status"], "focus"),
            ("Requirement edited   " + demo["scenarios"]["changed_requirement"]["status"], ""),
            ("Output restored      " + demo["scenarios"]["reverified"]["status"], "command"),
        ]),
    ], "Now change the artifact. The old receipt stays on disk, but the evidence becomes stale. Rerun the check and it fails. Edit the criterion and the old result stays stale. Restore the approved output and run the check again to get a new passing receipt."),
    ("delegate", 15, [
        ("Recorded native Kiro CLI delegation · one-time approvals", [
            (proof["delegation"]["commander"], "command"),
            ("  ↳ " + proof["delegation"]["reviewer"], "bright"),
            ("      " + proof["delegation"]["delegated_tool_completed"] + "  /  criterion 1.1: " + proof["delegation"]["result"].upper(), "focus"),
            ("      " + proof["delegation"]["receipt_id"], "muted"),
        ]),
    ], "For a second look, the Kiro commander delegates to the named Kujo code reviewer. Kiro asks for permission to delegate and to read the evidence. The reviewer retrieves the same receipt for criterion one point one."),
    ("workcell", 14, [
        ("Recorded Kujo Workcell execution", [
            ("Loop Engineering   network: " + proof["workcell"]["network_mode"], "command"),
            (str(proof["workcell"]["verified_manifest_files"]) + " manifest files verified", "bright"),
        ]),
        ("Recorded WebOps Factory fixture", [
            ("package verified   /   provider calls: " + str(proof["webops_fixture"]["provider_calls"]), "command"),
            ("status: " + proof["webops_fixture"]["status"], "focus"),
        ]),
    ], "Workcell verified twelve manifest files in a Docker container with networking off. A Web Ops fixture verified its package with zero provider calls and stopped at approval."),
    ("release", 10, [
        ("Recorded Kujo ShipCheck run", [
            ("gate passed       " + str(proof["shipcheck"]["passed"]) + " checks passed", "command"),
            ("warnings          " + str(proof["shipcheck"]["warnings"]), "bright"),
            ("failed errors     " + str(proof["shipcheck"]["failed_errors"]), ""),
        ]),
    ], "Before a release, ShipCheck reports the gate and its warnings. The spec, verification status, and receipts give you a record you can return to."),
    ("outro", 4.8, [], ""),
]
titles = {"install": "Connect the workspace", "spec": "Start with a Kiro spec",
          "verify": "Verify the requirement", "freshness": "Change the spec. Recheck the proof.",
          "delegate": "Delegate an evidence review", "workcell": "Run with boundaries",
          "release": "Check release readiness"}
notes = {"install": "Example paths shown. Install the pinned Kujo Eval source to run verification.",
         "spec": "Criterion 1.1 · status before verification: implemented_unverified",
         "verify": "Passed on the configured file digest check.",
         "freshness": "Rebind the revised criterion before rerunning. Historical receipts remain inspectable.",
         "delegate": "The reviewer read existing evidence. The original check remained the source of the result.",
         "workcell": "Separate local qualification runs. The factory fixture stopped at approval.",
         "release": "Example gate output from a fixture workspace."}
scene_css = """
#root{position:absolute;inset:0;background:#151515;color:#f4f4f0;padding:80px 110px;font-family:Inter,-apple-system,sans-serif;overflow:hidden}
#root::after{position:absolute;inset:0;pointer-events:none;content:"";opacity:.13;background:repeating-linear-gradient(0deg, transparent 0 5px,#ffffff12 5px 6px)}
.brand{display:flex;align-items:center;justify-content:space-between;letter-spacing:.08em;font:26px Departure,monospace;text-transform:uppercase;padding-bottom:32px;border-bottom:1px solid #626262;color:#c8c8c3}
.brand .edition{color:#a0a09a}
#root h1{margin:36px 0 35px;font-size:82px;letter-spacing:-.055em;font-weight:650;line-height:1}
.terminal{border:1px solid #767671;border-radius:18px;background:#1e1e1e;overflow:hidden;margin:0 0 22px}
.term-head{padding:16px 31px;background:#2b2b2a;letter-spacing:.008em;color:#d4d4ce;font:25px Departure,monospace;border-bottom:1px solid #626259}
.term-output{padding:20px 31px 24px}
.row{margin:0;white-space:pre;font:31px/1.48 Departure,monospace;color:#cecec8}
.row.command{color:#f9f9f5}.row.focus{color:#161616;background:#deded7;width:fit-content;padding-right:16px}
.row.bright{color:#fff}.row.muted{color:#aaa9a4}
#root .note{position:absolute;bottom:69px;left:110px;max-width:1700px;font:26px Departure,monospace;color:#c3c3bd;margin:0;padding-top:21px;border-top:1px solid #626262;width:1700px}
"""
for id, duration, panels, narration in chapters:
    dest = Path("compositions") / (id + ".html")
    if not panels:
        old = dest.read_text().replace("hermes-logo.png", "kiro-logo.svg")
        old = old.replace("Kujo Hermes · v0.1.0", "Kiro CLI walkthrough").replace("Hermes", "Kiro")
        old = old.replace("Native tools. Real evidence.", "From spec to proof")
        old = old.replace("github.com/kujolang/kujo-hermes", "kujolang.ai")
        import re
        old = re.sub(r'data-duration="(?:3\.8|4\.67)"', f'data-duration="{duration}"', old)
        dest.write_text(old)
        continue
    boards = []
    for label, rows in panels:
        rendered = "".join(f'<p class="row {cls}">{escape(row)}</p>' for row, cls in rows)
        boards.append(f'<div class="terminal"><div class="term-head">{escape(label)}</div><div class="term-output">{rendered}</div></div>')
    scene = f"""<template><style>{scene_css}</style>
<section id="root" data-composition-id="{id}" data-width="1920" data-height="1080" data-duration="{duration}">
<header class="brand"><span>Kujo × Kiro</span><span class="edition">Kiro CLI walkthrough</span></header>
<h1>{escape(titles[id])}</h1>
{''.join(boards)}
<p class="note">{escape(notes[id])}</p>
</section>
<script>
const selector = '[data-composition-id="{id}"] .row';
const tl = gsap.timeline({{paused:true}});
tl.fromTo(selector, {{opacity:0, y:8}}, {{opacity:1,y:0,duration:.24,stagger:{1.4 if id == 'freshness' else .22},ease:'power2.out'}}, .35);
window.__timelines=window.__timelines||{{}}; window.__timelines['{id}']=tl;
</script></template>"""
    dest.write_text(scene)

root_css = """
@font-face{font-family:Departure;src:url('assets/DepartureMono-Regular.woff2')}
*{box-sizing:border-box}
html,body{margin:0;width:1920px;height:1080px;overflow:hidden;background:#060606}
#main{position:relative;width:100%;height:100%}
.glitch{position:absolute;inset:0;overflow:hidden;z-index:9;pointer-events:none}
.slice{position:absolute;left:-8%;width:116%;opacity:0;transform-origin:left center;background:#eee}
.slice:nth-child(1){top:7%;height:7%}.slice:nth-child(2){top:23%;height:2.5%;background:#aaa}
.slice:nth-child(3){top:42%;height:14%;background:#101010}.slice:nth-child(4){top:66%;height:4%;background:#777}
.slice:nth-child(5){top:84%;height:10%}
"""
blocks = []
animations = []
starts = []
position = 0
for i, (id, duration, _, voice) in enumerate(chapters):
    starts.append({"chapter": id, "start": position, "duration": duration, "voice": voice})
    blocks.append(f'<div class="clip" id="mount-{id}" data-composition-id="{id}" data-composition-src="compositions/{id}.html" data-start="{position}" data-duration="{duration}" data-track-index="1" data-width="1920" data-height="1080"></div>')
    if i:
        t = position - .25
        blocks.append(f'<div class="clip glitch" id="glitch-{i}" data-start="{t}" data-duration=".58" data-track-index="3">' + '<div class="slice" data-layout-ignore></div>' * 5 + '</div>')
        animations.append(f"""tl.fromTo('#glitch-{i} .slice',{{opacity:0,x:-220,scaleX:.28}},{{opacity:.74,x:120,scaleX:1,duration:.08,stagger:.025,ease:'steps(1)'}},{t})
        .to('#glitch-{i} .slice',{{x:-90,duration:.06,stagger:.018,ease:'steps(1)'}},{t+.15})
        .to('#glitch-{i} .slice',{{opacity:0,x:340,duration:.1,stagger:.012,ease:'power4.in'}},{position + .04});""")
    position += duration
Path("index.html").write_text(f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Kujo Kiro · From spec to proof</title>
<script src="assets/gsap.min.js"></script><style>{root_css}</style></head>
<body><div id="main" data-composition-id="main" data-start="0" data-duration="{position}" data-width="1920" data-height="1080">
{chr(10).join(blocks)}
<audio id="master-audio" class="clip" src="assets/master.m4a" data-start="0" data-duration="{position}" data-track-index="2"></audio>
</div><script>const tl=gsap.timeline({{paused:true}});{chr(10).join(animations)}
window.__timelines=window.__timelines||{{}}; window.__timelines.main=tl;</script></body></html>""")
Path("timeline.json").write_text(json.dumps(starts, indent=2) + "\n")
