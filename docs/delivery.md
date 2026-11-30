# Kujo Kiro 0.1.0 baseline delivery report

The [expanded integration status](integration-status.md) records the follow-up execution, agent, and factory bindings and their verification.

**Release verdict: blocked.** The standalone `kujo-kiro` repository contains a working local verification candidate. The bridge was exercised with canonical Kujo tools, and Kiro CLI installed and removed its Power. Signed-in native qualification, independent review and broad execution parity remain open. No shared Kujo repository was modified.

## Architecture and compatibility

One project-scoped stdio server supports IDE and CLI configuration. Kujo extracts and links requirements, fingerprints known dependencies, translates contracts and calls canonical Eval. A small Node transport and operating-system layer enforce registration, process deadlines, cancellation, filesystem state ownership, and atomic publication. The Power uses Kiro's open Agent Plugins format. It adds skills through native installation. The optional workspace review server runs the unmodified Grok Build gateway. See [architecture](audit.md), [installation](operations.md), and [security](../SECURITY.md).

| Surface | Evidence and status |
| --- | --- |
| Kiro IDE 1.5.49, macOS x64 | Signed bundle verified. Actual workbench and extension host launched on the disposable fixture. The isolated fixture was reported untrusted. Signed-in MCP execution, Power activation and hook delivery still need qualification. |
| Kiro CLI 3.8.0, macOS x64 | Official binary checksum verified. Local Power install and removal passed. CLI MCP list/status required login. There was no signed-in model run. |
| Linux and macOS ARM64 | Portable POSIX design. The Ubuntu offline CI job passed. Native host tests on Linux and ARM64 remain open. |
| Windows, CLI V2, hosted Kiro | Unqualified. The installer uses POSIX ownership and launch semantics. |

The platform baseline and integration format come from official Kiro documentation. [Host probe record](evidence/hosts.json) · [Platform references](audit.md)

## Tools and parity

The workspace server registers 6 tools by default and 7 with configured Eval and bindings. The optional upstream server adds its 6 schemas as a distinct registration. The Power installs 2 skills. Optional native assets include 2 independently installable manual steering files and 4 read-only hook definitions. The offline hook action itself was executed. [Capability reference](capabilities.md)

The refreshed inventory contains 82 unique Ability IDs, including all 51 historical Hermes IDs. It also catalogs 17 Pi-specific host operations, 85 agents, 136 source skills, 44 workflow entries, and 5 factories. Catalog coverage against the audited Grok Build Ability union is **82/82 (100%)**. Canonical execution coverage against that same union is **3/82 (3.7%)** through the optional gateway. Those 3 cover **3/3 (100%)** of the executable canonical Ability bindings documented in the Grok Build reference. Two additional read-only gateway operations are catalog and receipt equivalents and are excluded from execution parity. Kiro's local bridge separately executes one canonical Eval check. It does not count toward static Ability ID execution coverage. Real signed-in Kiro execution evidence for the Ability union is **0/82**. [Ability matrix](../manifests/abilities.json) · [Upstream gateway probe](evidence/review-gateway.json)

The five factory descriptors cover Software, WebOps, VideoOps, Publishing House and Product Launch. Mission translation, invocation, approval and artifacts remain upstream. Agent Registry discovery is working. Native agent and team installation, Chain of Command, and independent delegation are uncovered. Dispatch, Workcell, RunLedger and the wider governance and orchestration surface are cataloged rather than executed. [Capability dispositions](capabilities.md)

## Verification and evidence

19 automated test cases passed locally on macOS x64. The same offline suite passed in [Ubuntu CI](https://github.com/kujolang/kujo-kiro/actions/runs/46529232129). These include real Kujo workers and Eval digests, protocol integration, installer conflict and removal behavior, cancellation, timeout, receipt integrity, symlink and credential-name rejection, selective freshness, and unsupported input outcomes. The local, explicitly generated Kujo Spec draft separately passed canonical strict validation with zero errors and warnings. The optional upstream gateway executed PatchBrief, ChangeBucket and ShipCheck through a direct stdio client. Its ShipCheck product gate failed on the intentionally incomplete fixture. See the recorded pricing demo for pass, failed completion, stale artifact and changed criterion evidence. The implementation and revision of the pricing artifact were local fixture operations.

Evidence is stored under the private binding directory in `evidence/`. A receipt includes a workspace identifier, source fingerprint, evaluator revision, selected requirements, observed digests and a checksum. The native Markdown stays authoritative. Effectful model demos, a passing release-gate fixture, wide agent or factory execution and cross-host continuity remain open. [Pricing receipts](evidence/spec-demo.json) · [Grok Build receipts](evidence/review-gateway.json) · [Examples and limitations](specs.md)

## Performance

The local recorded benchmark ran on an Intel i7-9750H with 16 GiB of RAM, macOS 26.6.2, Node 26.12.1 and Kujo 1.10.0. It measures cold initialization, tool-list time, ten samples of discovery and spec processing, resident transport memory, and serialized schema/skill bytes. The fixture evidence includes installation, verification and hook timing. It is a small-workspace measurement. Worker peak memory, model tokenizer overhead, longer concurrent soak and evidence-growth performance remain unmeasured. The runtime caps active receipts at 256 per workspace. [Benchmark data](evidence/benchmark.json) · [Fixture timings](evidence/spec-demo.json)

The runtime surface comprises 265 lines of Kujo, 676 lines of Node JavaScript, and a 4-line POSIX launcher, counted with `wc -l` under `src/` and `bin/` and including comments. Host code implements process and configuration safety, transport, and private receipt persistence. The reused inventory extractor is Python and runs during release preparation. The Eval source is independently pinned and excluded from the line counts.

## Security and publication

Implementation review checked privilege boundaries, owner-private policy admission, path confinement, subprocess environment, no auto-approval, file bounds, workspace identity, receipt integrity and revocation. Existing host approvals still apply. A same-user process, runtime binary or operator-selected external gateway remains within the local trust boundary. Independent security and release review are outstanding. [Security model](../SECURITY.md)

The versioned local archive and checksum are built with `npm run package`. Workspace installation steps, CLI and IDE onboarding and Power submission copy are prepared. The source lives in the private `kujolang/kujo-kiro` repository. A public release, package publication, marketplace submission, website publication and paid Kiro demo require authorization. [Release materials](release.md)
