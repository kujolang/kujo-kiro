# Kujo Kiro

[![Version](https://img.shields.io/badge/version-0.2.0-black)](CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)
[![built with Kujo](https://img.shields.io/badge/built%20with-Kujo-white.svg)](https://github.com/kujolang/kujo)
[![Status](https://img.shields.io/badge/Kiro%20CLI-verified-black)](docs/integration-status.md)

Run local acceptance checks for [Kiro](https://kiro.dev/) specifications. Kujo links numbered requirements to design decisions and tasks, records what each approved check found, and flags stale evidence when the spec or checked artifact changes.

**Kiro CLI release.** A signed-in Kiro CLI 3.8.0 session verified a specification and retrieved its receipt. Live MCP discovery and native hooks in the Kiro IDE still need qualification. [Integration status](docs/integration-status.md)

## Install

Use Node.js 22 or newer and [Kujo 1.10.0](https://github.com/kujolang/kujo/releases/tag/v1.10.0). Extract the checksum-verified GitHub release archive or clone the tag to a stable location outside the project you want Kiro to open. [GitHub releases](https://github.com/kujolang/kujo-kiro/releases)

```sh
git clone --branch v0.2.0 --single-branch git@github.com:kujolang/kujo-kiro.git
cd kujo-kiro
./bin/kujo-kiro install --workspace /absolute/path/to/project --kujo "$(command -v kujo)"
```

Open the bound project in Kiro and confirm the workspace trust and MCP prompts. Ask Kiro to run `kujo_doctor` to check the connection. For the optional Power, import the `power/` folder in the IDE or run `kiro-cli powers install /absolute/path/to/kujo-kiro/power` in CLI V3. [Installation and removal](docs/operations.md)

## First use

Ask Kiro to run `kujo_spec_status` with the name of a folder under `.kiro/specs/`. The result links each requirement to its source, related tasks, and current verification status. A checked task records implementation progress. Passing checks supply verification evidence.

To run a check, install the pinned Eval source and bind a criterion to an approved artifact digest. Preview the check with `kujo_spec_contract`, run it with `kujo_spec_verify`, then look up its receipt with `kujo_evidence`. Kujo runs the checks locally and saves receipts on disk. [Spec guide and pricing demo](docs/specs.md)

## What it adds to Kiro

| Area | Current support |
| --- | --- |
| Specs and verification | Requirement and task links, local Spec draft export, approved Eval file digest checks, and selective reverification. |
| Evidence | Local checksummed receipts and requirement-level results. |
| Native guidance | Five Power skills, optional steering, and read-only spec observation hooks. |
| Ability profiles | Canonical local execution and receipts for installed Kujo tools. Effectful calls use digest-bound approval. |
| Agents and factories | Restricted Agent Registry profiles, optional named Kiro delegation, and canonical factory and collaboration connectors. |
| Repository review | Optional Grok Build gateway for PatchBrief, ChangeBucket, and ShipCheck. |
| Discovery | Search and inspect Kujo Abilities, agents, skills, workflows, and factory descriptors. |

[Ability profiles and setup](docs/ability-profiles.md) · [Capability reference](docs/capabilities.md) · [Platform audit](docs/audit.md) · [Security](SECURITY.md) · [Development and release](docs/release.md)
