"""Keep only shareable fields from the synthetic qualification runs."""
import json
import pathlib
import sys

repo, signed_in = map(pathlib.Path, sys.argv[1:])
out = pathlib.Path("evidence")
native = json.loads((repo / "docs/evidence/native-qualification.json").read_text())
release = json.loads((repo / "docs/evidence/release-qualification.json").read_text())
lines = (out / "kiro-mcp-list.private.log").read_text()
assert "kujo-kiro" in lines
events = []
for line in (signed_in / "kiro-cli-live.jsonl").read_text().splitlines():
    event = json.loads(line).get("data", {}).get("update", {})
    if event.get("status") == "completed" and event.get("title") in {
        "@kujo-kiro/kujo_spec_verify", "@kujo-kiro/kujo_evidence"
    }:
        body = json.loads(event["rawOutput"]["response"])
        assert native["cli"]["receipt_id"] in json.dumps(body)
        if "spec_verify" in event["title"]:
            assert event["rawInput"] == {"spec": "pricing"}
        else:
            assert event["rawInput"] == {"id": native["cli"]["receipt_id"]}
        events.append({"tool": event["title"], "input": event["rawInput"], "status": event["status"]})
assert len(events) == 2
fixture = repo / "examples/pricing/.kiro/specs/pricing"
requirements = (fixture / "requirements.md").read_text().splitlines()
tasks = (fixture / "tasks.md").read_text().splitlines()
design = (fixture / "design.md").read_text().splitlines()
loop = release["loop_engineering"]
webops = release["webops"]
suite = release["shipcheck"]
data = {
    "versions": {"kiro_cli": native["cli"]["version"], "kujo": native["kujo_runtime"]},
    "mcp_list": "• kujo-kiro",
    "fixture": {"requirement": requirements[2], "criterion": requirements[8],
                "task": tasks[2], "task_link": tasks[3].strip(),
                "design": design[4]},
    "signed_in_kiro": {
        "events": events,
        **{k: native["cli"][k] for k in ("criteria", "receipt_id", "receipt_sha256", "host_response_matches_local_receipt")},
    },
    "delegation": release["cli_delegation"],
    "workcell": {k: loop[k] for k in ("workcell_run_id", "network_mode", "verified_manifest_files", "receipt_id")},
    "webops_fixture": {k: webops[k] for k in ("mode", "status", "provider_calls", "package_verified", "verify_receipt_id")},
    "shipcheck": suite["summary"],
}
(out / "walkthrough.json").write_text(json.dumps(data, indent=2) + "\n")
