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
        for row in [*index, *parity["abilities"]]:
            if row["id"] in operations:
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
