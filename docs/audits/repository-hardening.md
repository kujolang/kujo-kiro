# Kujo Kiro hardening

Date: 2026-12-01

## Repository and baseline

| Item | Recorded value |
| --- | --- |
| Repository and branch | `kujolang/kujo-kiro`, `main` |
| Starting revision | `cabd9f4f116e7f5857c66fb2c7bc50a866c7870b` |
| Verified implementation | `2f1db0995c36ff283fed532ad27d1a452c713b10` |
| Runtime | Kujo 1.10.0, macOS Darwin 25.6.0 x64, Intel i7-9750H, 16 GiB RAM |
| Baseline | `npm test` on Node 26.12.1 passed all 29 tests. Local canonical source checkouts enabled all optional test cases. |
| Scope | Workspace CLI and hooks, stdio MCP, spec and evidence, Ability workers, grants and canonical connectors, local tests, and installation packaging. |
| Dependencies | Node standard library, pinned Kujo and Eval, pinned CMD adapter and operator-selected canonical sources. The dependency manifests and pins are retained. |
| Host qualification | Local stdio tests exercised the actual Kiro launcher protocol without a signed-in Kiro model session. Existing signed-in IDE and native hook qualification gaps remain open. |

The baseline tree was clean. The fixture exercised local copies of the pricing spec and canonical test sources. No provider calls or production workspace changes were needed. The promotional film was outside the implementation scope.

## Findings and changes

| ID | Priority | Area | Finding and evidence | Change and proof | Status |
| --- | --- | --- | --- | --- | --- |
| K1 | P0 | Uninstall | `cli.mjs` parsed and checked workspace MCP settings before revoking the private binding. An edited entry could prevent revocation. | Disable the binding and rotate the Ability epoch before workspace cleanup. The edited-registration test checks that the entry is preserved and the binding is disabled. | Fixed |
| K2 | P0 | Install | Policy and MCP inputs fit their read caps independently. Their serialized output could exceed the cap read by the next launch. The binding was published before workspace writes. | Check both output sizes before publication. Publish the enabled binding last. Test both size rejections and ensure prior binding and settings bytes remain usable. | Fixed |
| K3 | P0 | Evidence | Verification picked work from a pre-lock receipt scan. A request could acquire the lock using stale pending-work decisions. | Select pending checks under the lock and reuse the receipt listing for the storage limit. Parallel workers yield one receipt. An explicit requirement remains rerunnable. | Fixed |
| K4 | P0 | Evidence | Setup could edit the binding between the final binding check and the evidence rename. | Take the configuration lock for the final binding comparison and atomic rename. The conflict test checks that no receipt is published while setup owns that lock. | Fixed |
| K5 | P0 | Runtime | A long-lived service cached successful version validation without accounting for a different path or an atomically replaced executable. | Tie the check to the path and file identity. Test replacement at the same path with an incompatible version. Workspace identity comparison also uses individual fields and a stable field order for receipt IDs. | Fixed |
| K6 | P0 | Cancellation | The parent killed the Ability worker immediately and the worker supplied no signal to the canonical runtime. A terminal interrupt also bypassed the child cleanup path. | Propagate cancellation to the canonical runtime and the executing command. Give it a bounded grace period before forced termination. Test MCP-style cancellation and direct terminal interruption with an inert local worker, including persisted cancelled receipts. | Fixed |
| K7 | P0 | Connector lifecycle | The connector translated termination by signal into exit status zero. Monitoring could overlap and the escalation timer outlived a child that had exited. | Preserve signal failures, serialize monitor polls, and cancel escalation on close. Verify a signal-terminated fixture exits 143. | Fixed |
| K8 | P1 | File memory | Every bounded file read retained an allocation sized to its maximum, including small receipt and config files. | Size the backing buffer from descriptor metadata and use one extra byte to detect growth. Test short and empty files and cap rejection. | Fixed |
| K9 | P1 | Process contract | A subprocess killed by signal could return a null exit code to callers using captured exit status. Input serialization occurred after launch. | Fail on signal termination and serialize before starting the subprocess. Extend worker tests for signal failure and typed cancellation. | Fixed |
| K10 | P1 | MCP transport | Malformed UTF-8 could become replacement characters before JSON validation. Null arguments bypassed validation for empty-input tools. Duplicate active request IDs could share a response ID. Backpressure was checked after full chunks. | Decode complete frames strictly, validate explicit null arguments, report duplicate IDs without reusing the active ID, and honor backpressure between frames. Add malformed frame, duplicate ID, initialization, and fill-limit regressions. | Fixed |
| K11 | P2 | Input contracts | CLI requirement filters accepted nonnumeric inputs. Ability preflight skipped canonical string patterns. | Share the requirement ID format across CLI execution and MCP. Enforce pinned schema patterns before issuing or using a plan. | Fixed |
| K12 | P1 | CI scope | The checked-in CI job provisions core fixtures and allows optional-source cases to skip. It cannot certify the same set of locally available sources. | Keep the local full-source verification receipt distinct from CI coverage. The existing fixture provisioning follow-up remains tracked. | Open |
| K13 | P2 | Interrupted execution | A hard kill can leave a directory lock or an unresolved upstream keyed operation. External work may already have started. | Document lock recovery and retained evidence. Preserve upstream replay behavior. | Open |

## Efficiency

The small-file allocation check retained the buffers from 256 reads of the same 880-byte private binding with a configured cap of 65,536 bytes. It compared the baseline and changed implementations in the same Node process. Total distinct backing storage was 16,777,472 bytes before and 225,536 bytes after, a 98.7% reduction in this allocation test. This measurement is for backing buffers and does not estimate process RSS.

The stdio benchmark alternated the archived baseline and current source on the same pricing fixture. Each of three fresh sessions per revision made ten discovery and ten status calls. Values below show the session median and observed range. The sample is too small to establish a general latency change.

| Metric | Baseline | Hardened |
| --- | ---: | ---: |
| Cold initialize, ms | 422.2 (363.5–616.1) | 515.4 (375.5–539.3) |
| Factory discovery, median ms | 82.7 (78.7–83.1) | 78.7 (78.3–80.2) |
| Spec status, median ms | 66.5 (65.3–67.4) | 66.2 (66.2–69.8) |
| Idle parent RSS, KiB | 48,232 (48,044–48,304) | 48,588 (48,468–48,632) |

The default profile registers six tools and serializes 2,452 bytes in `tools/list`. Both revisions produced those counts. The five Power skill descriptions totaled 3,127 bytes. The catalog and capability matrix are read on demand, and the full profile reuses a fixed set of generic Ability tools. Large command details stay in local receipts while tools return summaries. Structured content and the compatible text representation remain part of the MCP response contract. Model token counts were not measured.

## Coverage and security boundaries

| Checklist phases | Disposition |
| --- | --- |
| 0–2 · Ground truth, baseline and complexity | Inspected the entry points, Canonical CMD adapter exports, native source workers, settings and approval state, docs, Kiro MCP fixture, and existing tests. Removed the redundant verify-path receipt listing and retained existing module boundaries. |
| 3–6 · Runtime, memory, AI context and outputs | Measured stdio discovery and status, registry bytes and bounded-read allocation. Inspected discovery paging, evidence retrieval, profile registration, replay receipts and bounded response framing. |
| 7–10 · Semantics, security, state and contracts | Traced installation and revocation, live reconfiguration, same-path runtime replacement, atomic evidence publication, ID handling, subprocess cancellation and connector lifecycle. Retained private ownership, digest checks, denied host-effect defaults, and explicit operator approvals. |
| 11–13 · Dependencies, tests and CI | Inspected the dependency pins, offline CI, artifact archive and test conditions. Added focused regressions to the existing suite and checked the supported Node 22 runtime locally. |
| 14–16 · Docs, agent use and dead weight | Updated operator recovery, limits, cancellation and provenance. Retained optional workflows and the editable demo because they have documented consumers. |
| 17–18 · Implementation and verification | Applied the fixes above and reran the checks in the receipt below. |

Private state, operator-installed runtimes and canonical source checkout ownership remain trust boundaries. The Kiro result reports Kujo observations. External provider or engine actions require their own evidence. Cooperative cancellation improves cleanup and receipt preservation. A signal or an engine shutdown cannot guarantee rollback of side effects.

## Compatibility and follow-ups

CLI names, MCP tool names and result schemas, the private binding and evidence formats, dependency pins, and environment variables are retained. Corrected behaviors include terminal interrupt status 130, terminal termination status 143, explicit invalid requirement errors, unchanged workspace settings when formatted output is too large, and a disabled binding after a cleanup conflict. Live setup can cause a verification attempt to return `binding_changed` safely. No configuration migration is required.

- **P0:** No known regression from the implemented fixes in the verified scope.
- **P1:** Signed-in IDE discovery and native hook delivery still require qualification. CI coverage for the remaining optional sources still needs the pinned fixtures.
- **P2:** Kujo CMD and the canonical controllers own reconciliation of interrupted keyed actions and external activity. The adapter retains the upstream reservation when outcome is unresolved. No upstream change is required to run these fixes.
- **Needs more evidence:** Live container cancellation, host workloads under substantial contention, and service-provider runs were not exercised in this pass.
- **Not worth changing:** No additional abstraction or dependency is justified solely to reduce the size of the current adapter modules.

## Verification receipt

| Command or fixture | Result |
| --- | --- |
| `npm test` at baseline, Node 26.12.1 | 29 passed, 0 skipped. |
| `node --test tests/*.test.mjs`, Node 22.23.4 | 36 passed, 0 skipped on the verified implementation. |
| `node --test --test-name-pattern='MCP registers&#124;oversized&#124;runtime again&#124;bounded file&#124;concurrent workers&#124;configuration lock&#124;cancellation reaches&#124;signal termination&#124;worker deadlines' tests/integration.test.mjs`, Node 26.12.1 | 9 focused cases passed on the verified implementation. An earlier test run exposed an ambiguous filesystem notification in the terminal fixture. Separate readiness directories fixed the fixture. |
| `node --check` on each `src/*.mjs`, `scripts/*.mjs`, and `tests/*.mjs` | Passed. |
| `bash -n bin/kujo-kiro scripts/package.sh` and `git diff --check` | Passed. |
| `node scripts/bench.mjs <binding> pricing` and the direct `boundedFile` allocation check | Passes and measurements recorded above. |
| `npm run package` and `(cd dist && shasum -a 256 -c SHA256SUMS)` | Passed. The implementation archive was 139,573 bytes, compared with 136087 for the baseline Git archive using the same gzip settings and prefix. The walkthrough media stayed outside the installation archive. |
| `node scripts/demo.mjs <kujo> <eval>` from the extracted package, Node 22.23.4 | Passed. The fixture verified a reviewed digest, marked changed evidence stale, produced a failure, and verified the corrected artifact. |

Raw test output and individual benchmark samples are in the local scratch artifacts from this run. The recorded timing values are specific to this machine.
