# Expanded integration verification

Kujo Kiro now has an opt-in execution profile and canonical agent and factory connections. The integration supports actual local execution where a tool's requirements are met. Signed-in Kiro CLI verified a specification and retrieved its receipt. The v0.2.0 release covers the verified CLI workflow. Wider qualification still requires IDE execution and an independent final review.

## What was verified

- The full profile defines runtime bindings for all 82 audited Ability IDs. A binding may require local source, service configuration, or operator approval. The count includes bounded source execution, static Foreman verification, candidate-only Foreman repair, and Loop Engineering on a committed snapshot. The matrix records each execution scope. [Ability matrix](../manifests/abilities.json)
- The local suite exercises canonical Dispatch workflow validation and an approved, model-free Dispatch run that pauses at the upstream human gate. The tests reject a decision on modified state, then approve and resume the original run. They exercise the two canonical MCP core reads. An approved Workcell run on a dedicated local Docker engine finished successfully and passed the upstream evidence integrity check. [Native and Workcell evidence](evidence/native-qualification.json) RunLedger executes with a fresh approval, rejects changed file bytes, and produces a retained receipt for identical replay.
- The suite verifies the CLI's deterministic Registry projection and the Kiro commander selector for a named, non-recursive review. CLI 3.8.0 installed and removed the updated five-skill Power. After operator sign-in, the actual CLI validated the generated review profile and read the fixture workspace’s enabled `kujo-kiro` MCP registration. A signed-in CLI session invoked verification and evidence retrieval. The evidence returned by Kiro matched the local receipt. IDE 1.5.49 signed in. The IDE did not discover the workspace Kujo tools after folder trust. [Native and Workcell evidence](evidence/native-qualification.json)
- A local MCP client connected using the generated registration for Software Factory. Its canonical admission tool accepted a typed fixture and left execution authority unset. The real Collaboration adapter returned one enrolled specialist from its bound local workspace. [Connector results](evidence/canonical-connectors.json)
- The earlier Spec bridge passed its pricing fixture using canonical Eval. The expanded terminal export generates a Software Factory mission draft from reviewed, numbered criteria. [Spec evidence](evidence/spec-demo.json)

- The Kiro CLI commander delegated evidence inspection to the configured reviewer with one-time approval. The reviewer called `kujo_evidence` and returned the correct receipt and criterion result. WebOps completed a browser-backed fixture run with zero provider calls. Its package passed canonical verification and awaits approval. ShipCheck passed the repository gate with five warnings. [Release qualification](evidence/release-qualification.json)
- A Linux container ran Loop Engineering on the committed pricing fixture with networking disabled. The canonical Workcell verifier validated the exported evidence. Local tests exercise offline RAG indexing and retrieval, MCP scaffold generation, Agents SDK smoke examples, Foreman checks and candidate repair, and operator-configured service adapters over loopback fixtures. Optional upstream-dependent tests require local source checkouts. [Ability profiles](ability-profiles.md)

## Scope that still needs qualification

| Surface | Outstanding |
| --- | --- |
| Kiro IDE and CLI | Signed-in CLI verification and receipt retrieval passed. IDE sign-in is visible. Live IDE MCP discovery, native hook delivery, IDE Power activation, and cross-host receipt continuity remain unqualified. |
| Agents | One evidence-backed CLI handoff passed. A substantive independent source review, collaboration writes and cross-platform transports remain open. The adapter projects the compatible observe/propose subset and reports unsupported constraints. |
| Factories | WebOps fixture execution and artifact verification passed. Canonical Software Factory repository onboarding passed independently. Live provider-backed factory missions remain open. |
| Remaining execution scope | Reviewed source execution covers run snapshots. Source test snapshots and Foreman project test commands require a configured Workcell. Loop uses a local operator-pinned image. |
| Release | Independent code and security review, broader platform testing, and performance measurement of effectful workloads. |

The original [delivery report](delivery.md) records the base candidate. To install and exercise the expanded integration, start with [Ability profiles](ability-profiles.md).

## Discovery overhead

With the full Ability profile and spec inspection enabled, the local transport listed 10 tool schemas totaling 4,572 bytes. Median Ability discovery took 388 ms in ten samples. The record includes cold startup, spec processing, idle memory and the five skill sizes. [Expanded benchmark](evidence/expanded-benchmark.json)
