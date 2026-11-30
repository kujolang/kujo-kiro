# Expanded integration verification

Kujo Kiro now has an opt-in execution profile and canonical agent and factory connections. The integration supports actual local execution where a tool's requirements are met. Release readiness still requires signed-in Kiro qualification and an independent review.

## What was verified

- The full Ability profile defines 38 reused CMD bindings, four Workcell bindings, seven Kujo runtime bindings, and seven Kiro adapters to canonical factory commands. Across the prior 82-ID Ability inventory, 49 have live bindings when their sources are installed. This is 59.8% binding coverage. It is a count of projected contracts, with successful execution evidence for the tested subset. Several require a provider, browser, service, or runtime that the test host did not have.
- The local suite exercises canonical Dispatch workflow validation and an approved, model-free Dispatch run that pauses at the upstream human gate. It verifies Workcell inspection and rejection of a network-enabled definition. RunLedger executes with a fresh approval, rejects changed file bytes, and produces a retained receipt for identical replay.
- The suite verifies the CLI's deterministic Registry projection and the Kiro commander selector for a named, non-recursive review. CLI 3.8.0 installed and removed the updated five-skill Power. After operator sign-in, the actual CLI validated the generated review profile and read the fixture workspace’s enabled `kujo-kiro` MCP registration. These checks used no model calls.
- A local MCP client connected using the generated registration for Software Factory. Its canonical admission tool accepted a typed fixture and left execution authority unset. The real Collaboration adapter returned one enrolled specialist from its bound local workspace. [Connector results](evidence/canonical-connectors.json)
- The earlier Spec bridge passed its pricing fixture using canonical Eval. The expanded terminal export generates a Software Factory mission draft from reviewed, numbered criteria. [Spec evidence](evidence/spec-demo.json)

## Scope that still needs qualification

| Surface | Outstanding |
| --- | --- |
| Kiro IDE and CLI | The signed-in CLI reads the workspace registration. Live tool invocation, IDE qualification, permissions, hooks, delegation, and cross-host receipt continuity remain open. |
| Workcell | A completed local container run and evidence verification. Docker was unavailable on the test host. |
| Agents | Live independent agent review, native delegation provenance, and canonical collaboration writes and cross-platform transports. The adapter projects the compatible observe/propose subset and reports unsupported constraints. |
| Factories | End-to-end provider-backed mission submission and resulting artifacts. Software Factory admission and the local connector are qualified independently. |
| Remaining Ability inventory | Thirty-three audited IDs still have discovery entries only. Services, backends, and older host-specific operations require their own canonical execution and policy bindings. |
| Release | Independent code and security review, broader platform testing, and performance measurement of effectful workloads. |

The original [delivery report](delivery.md) records the base candidate. To install and exercise the expanded integration, start with [Ability profiles](ability-profiles.md).

## Discovery overhead

With the full Ability profile and spec inspection enabled, the local transport listed 10 tool schemas totaling 4,572 bytes. Median Ability discovery took 388 ms in ten samples. The record includes cold startup, spec processing, idle memory and the five skill sizes. [Expanded benchmark](evidence/expanded-benchmark.json)
