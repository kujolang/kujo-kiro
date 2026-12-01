"""Run the pinned Grok Build inventory extractor against committed local sources."""
import argparse
import json
import runpy
import subprocess
import sys
import tempfile
from pathlib import Path

REFERENCE = "90fbd747ac78c3eeb161934b33de0db7a138b0ef"
DEST = Path(__file__).resolve().parents[1] / "manifests"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ecosystem", type=Path)
    args = parser.parse_args()
    root = args.ecosystem.resolve()
    reference = root / "kujo-cursor"
    pin = subprocess.check_output(
        ["git", "-C", reference, "rev-parse", REFERENCE], text=True
    ).strip()
    script = subprocess.check_output(
        ["git", "-C", reference, "show", f"{pin}:scripts/snapshot.py"], text=True
    )
    with tempfile.TemporaryDirectory() as directory:
        scratch = Path(directory)
        (scratch / "manifests").mkdir()
        (scratch / "demos").mkdir()
        (scratch / "scripts").mkdir()
        entry = scratch / "scripts/snapshot.py"
        entry.write_text(script)
        sys.argv = [str(entry), str(root), "--refresh"]
        runpy.run_path(str(entry), run_name="__main__")
        parity = json.loads((scratch / "manifests/parity.json").read_text())
        index = json.loads((scratch / "manifests/catalog.json").read_text())
        operations = {
            "kujo.ability.catalog.list": "kujo_discover",
            "kujo.ability.receipts.list": "kujo_receipts",
            "kujo.patchbrief.changes.summarize": "kujo_execute",
            "kujo.changebucket.changes.measure": "kujo_execute",
            "kujo.shipcheck.repository.scan": "kujo_execute",
        }
        adapter = json.loads((DEST / "ability-adapter.json").read_text())
        canonical = json.loads(subprocess.check_output(
            ["git", "-C", root / "kujo-cmd", "show", adapter["revision"] + ":catalog/abilities.json"],
            text=True,
        ))
        projected = {entry["definition"]["id"] for entry in canonical}
        projected.update({
            "kujo.workflows.loop.run",
            "kujo.workcell.definition.validate", "kujo.workcell.definition.inspect",
            "kujo.opencode.starter.preview", "kujo.opencode.starter.create", "kujo.opencode.starter.inspect",
            "kujo.opencode.source.inspect", "kujo.opencode.source.format", "kujo.opencode.source.preview",
            "kujo.opencode.source.execute",
            "kujo.foreman.repair.apply-bounded", "kujo.foreman.verification.execute",
            "kujo.foreman.change.analyze", "kujo.foreman.verification.plan", "kujo.foreman.release.judge", "kujo.opencode.runledger.correlate",
            "kujo.mcp.repository.profile", "kujo.mcp.manifest.validate",
            "kujo.dispatch.runs.list", "kujo.dispatch.run.inspect", "kujo.dispatch.checkpoint.decide",
            "kujo.workcell.definition.run", "kujo.workcell.runtime.doctor",
            "kujo.runtime.version.inspect", "kujo.runtime.source.check", "kujo.runtime.source.run",
            "kujo.hermes.format.execute", "kujo.hermes.lint.execute",
            "kujo.hermes.lsp.complete.execute", "kujo.hermes.lsp.diagnostics.execute",
        })
        locally_tested = {
            "kujo.workflows.loop.run": ["kujo-workflows", "workcell", "local Docker image"],
            "kujo.opencode.starter.preview": ["kujo-opencode"],
            "kujo.opencode.starter.create": ["kujo-opencode"],
            "kujo.opencode.starter.inspect": ["kujo-opencode"],
            "kujo.opencode.source.execute": ["kujo-opencode", "restricted Kujo runtime"],
            "kujo.opencode.source.inspect": ["kujo-opencode"],
            "kujo.opencode.source.format": ["kujo-opencode"],
            "kujo.opencode.source.preview": ["kujo-opencode"],
            "kujo.foreman.repair.apply-bounded": ["kujo-foreman"],
            "kujo.foreman.verification.execute": ["kujo-foreman", "Kujo static check"],
            "kujo.foreman.change.analyze": ["kujo-foreman", "Git SHA-1 object store"],
            "kujo.foreman.verification.plan": ["kujo-foreman"],
            "kujo.foreman.release.judge": ["kujo-foreman"],
            "kujo.opencode.runledger.correlate": ["runledger"],
            "kujo.mcp.repository.profile": ["mcp", "ability"],
            "kujo.mcp.manifest.validate": ["mcp", "ability"],
            "kujo.dispatch.runs.list": ["dispatch"],
            "kujo.dispatch.run.inspect": ["dispatch"],
            "kujo.dispatch.checkpoint.decide": ["dispatch"],
            "kujo.workcell.definition.run": ["workcell", "local Docker or Podman"],
        }
        workspace_tools = {
            "kujo.hermes.mcp.make.execute": ["kujo-opencode", "mcp"],
            "kujo.opencode.mcp.preview": ["kujo-opencode", "mcp"],
            "kujo.opencode.mcp.generate": ["kujo-opencode", "mcp"],
            "kujo.opencode.agents.smoke": ["kujo-opencode", "agents-sdk"],
            **{f"kujo.opencode.knowledge.{operation}": ["kujo-opencode", "rag"]
               for operation in ("preview", "index", "status", "query", "recover")},
        }
        workspace_tools.update({
            f"kujo.opencode.{operation}": ["kujo-opencode", "operator-configured service"]
            for operation in ("gateway.list", "gateway.call", "leash.status", "leash.deliver", "watchdog.read")
        })
        projected.update(workspace_tools)
        locally_tested.update(workspace_tools)
        for row in [*index, *parity["abilities"]]:
            if row["kind"] == "ability" and row["id"] in projected:
                row["kiro"] = {
                    "status": "optional-ability-profile",
                    "tool": "kujo_ability_execute",
                    "dependency": f'kujolang/kujo-cmd@{adapter["revision"]}',
                    "ide": "qualification-pending",
                    "cli": "qualification-pending",
                }
                if row["id"] == "kujo.workflows.loop.run":
                    row["kiro"]["scope"] = "Network-disabled, committed Git snapshot with separate Workcell evidence."
                if row["id"] == "kujo.foreman.verification.execute":
                    row["kiro"]["scope"] = "Single-file static Kujo check. Project commands require Workcell."
                if row["id"] == "kujo.foreman.repair.apply-bounded":
                    row["kiro"]["scope"] = "Canonical documentation typo rule on a private candidate."
                if row["id"] == "kujo.opencode.source.execute":
                    row["kiro"]["scope"] = "Reviewed run snapshots in untrusted mode. Test snapshots require Workcell."
                if row["id"] in locally_tested:
                    row["kiro"]["runtime_dependencies"] = locally_tested[row["id"]]
                    row["kiro"]["offline_test"] = "tests/integration.test.mjs"
                if row["id"] == "kujo.workcell.definition.run":
                    row["kiro"]["qualified_local_run"] = "docs/evidence/native-qualification.json"
                if row["id"] in operations:
                    row["kiro"]["optional_grok_gateway_tool"] = operations[row["id"]]
            elif row["id"] in operations:
                row["kiro"] = {
                    "status": "optional-upstream-workspace-server",
                    "tool": operations[row["id"]],
                    "dependency": f"kujolang/kujo-cursor@{pin}",
                    "ide": "qualification-pending",
                    "cli": "qualification-pending",
                }
            else:
                row["kiro"] = {
                    "status": "discovery-only",
                    "tool": "kujo_catalog_inspect",
                    "ide": "qualification-pending",
                    "cli": "qualification-pending",
                }
        for filename, payload in {
            "catalog.json": index,
            "abilities.json": parity,
            "sources.json": json.loads((scratch / "manifests/ecosystem.json").read_text()),
        }.items():
            (DEST / filename).write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")


if __name__ == "__main__":
    main()
