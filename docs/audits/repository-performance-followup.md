# Kujo Kiro performance follow-up

Date: 2026-12-01

## Repository and baseline

| Item | Value |
| --- | --- |
| Repository and branch | `kujolang/kujo-kiro`, `main` |
| Starting revision | `43523a0f486edefa91a355834364b7cde1bab63e` |
| Verified implementation | `10d266a8d475b0ea55089622102b850c4f673565` |
| Purpose | Local Kiro spec verification, receipts, catalog discovery, and canonical Ability access. |
| Dependencies | Kujo 1.10.0, the pinned canonical Eval and CMD sources, Node 22.23.4. |
| Benchmark host | macOS Darwin 25.6.0 x64, Intel Core i7-9750H. |
| Baseline checks | All 41 Node 22 tests passed with zero skips. |

This pass follows the [initial performance audit](repository-performance.md). It targets the open question about distinct-artifact verification, the prior one-receipt timing ambiguity, and Markdown with many lines. The working tree was clean at the start. All workloads used disposable fixtures and actual local Kujo subprocesses. Live Kiro IDE latency, provider work, and promotional assets are outside the measured scope.

## Findings and changes

| ID | Priority | Area | Evidence and impact | Action and status |
| --- | --- | --- | --- | --- |
| F1 | P1 | Independent Eval checks | The pinned Eval implementation runs filesystem path probes for each distinct artifact. Sharing exact path and digest pairs helps duplicates, while unrelated files previously waited on one worker. The first baseline passed 36 distinct checks in 4.63 seconds. | Split larger distinct-path suites among at most four canonical workers, keeping all expectations for a single path in one batch. Merge complete results before the existing final observation and locked publication. Tests cover result order, mixed outcomes, worker failure, and retry. Fixed. |
| F2 | P1 | Markdown parsing | The interpreter's array append uses copy-on-write. Spec translation built a full masked copy of every Markdown file and appended unchanged source lines to bodies and preamble individually. | Handle fence state as lines are consumed and take raw body slices once per requirement. Preserve raw CRLF data in fingerprint input. The interleaved benchmark checks identical status projections and binding fingerprints. Fixed. |
| F3 | P1 | Status scheduling | The server waited for the spec projection before starting independent receipt reads. At the history limit, the request paid both latencies in series. | Run both bounded operations concurrently. Wait for both to settle and prefer spec errors, so receipt work stays inside the active MCP request. Tests retain old-receipt tamper detection and check source error priority. Fixed. |

## Measurements

Wall-clock milliseconds, reported as median and observed range. Each ordinary row has seven timed requests per revision. The 36-artifact rows have three per revision.

| Workload | Baseline ms | Hardened ms |
| --- | ---: | ---: |
| Status with 1 receipt | 58.7 (43.4–81.3) | 48.1 (43.0–78.1) |
| Status with 200 receipts | 94.6 (88.6–105.8) | 57.2 (54.2–181.5) |
| Line-heavy Markdown status | 240.6 (237.0–274.2) | 171.3 (155.0–198.0) |
| 4 distinct 512 KiB artifacts | 793.4 (715.9–1,132.0) | 799.8 (717.9–936.7) |
| 12 distinct 512 KiB artifacts | 1,952.4 (1,794.2–2,473.0) | 1,255.0 (1,030.0–1,376.4) |
| 36 distinct 512 KiB artifacts | 5,548.6 (5,260.0–5,817.5) | 2,080.2 (1,905.4–2,217.0) |
| 36 distinct 8 MiB artifacts | 15,875.5 (11,750.9–17,161.8) | 9,865.4 (8,851.8–9,908.3) |

The 36-artifact 8 MiB timings cover the whole request, including the initial parse and final artifact reread outside the Eval worker's deadline. Both revisions verified every criterion in both 36-artifact workloads. The 4-artifact and single-receipt ranges overlap. The 200-receipt candidate recorded one slower sample at 181.5 ms. [Raw measurements](../evidence/performance-followup-20261201.json)

The harness runs both MCP revisions against one physical workspace and the same binding. It alternates the order at each sample and leaves only one request in flight. Each workload gets one warm-up per revision. The stress fixture uses sparse files of 512 KiB each and four path components per checked file. The dense spec uses CRLF line endings, 1,500 preamble lines, and 6,000 fenced lines. Status history measures the same requirement with one and 200 receipts. The 200-receipt fixture is removed before benchmarking verification.

The census and raw wall times come from `scripts/performance-followup.mjs`. Timings apply to this local host. No token savings or change in process RSS was measured. The public catalog, its cache budget, and the schemas are unchanged. Approved operations, workspace evidence, and parent host context continue through the prior transport, with wide verification keeping one receipt and the same result fields.

## Trust and compatibility

The new lanes use the pinned canonical Eval checker with the same permitted operations and existing worker timeout. They start together and run only under the single workspace verification lock. A failed lane aborts peers and waits for their termination. Final source and artifact checks, receipt checksums, and the publication lock remain in force. Receipt history still checks each retained file and has the same memory and concurrency caps per scan, with that scan now overlapping the spec process.

CLI commands, MCP tools and fields, private config, digest inputs, receipts, environment variables, package layout, and dependency pins remain compatible. No upstream changes are required. Cold runtime initialization and external-controller reuse were inspected and retained as isolation boundaries.

### Checklist coverage

| Phases | Coverage |
| --- | --- |
| 0–2 | Read the current workspace, spec, Eval, MCP and ability entry points, their dependencies, and the last two audits. Verified the clean baseline and ran the full suite. |
| 3–6 | Compared bounded and wide verification, source-line handling, and receipt-history scheduling. Checked that paging, registration size, public output fields, and replay contracts remain intact. |
| 7–10 | Reviewed failure cleanup, cancellation, worker caps, receipt integrity, fence semantics, public error precedence, and independent final observation. |
| 11–13 | Retained dependency pins, checked package build and tests, and added focused coverage. Used outcome and equivalence assertions rather than CI timing thresholds. |
| 14–16 | Documented the measured changes, CLI reproduction, and evidence limits. The prior benchmark, optional operations, and useful artifacts remain in place. |
| 17–18 | Implemented three fixes and tested the resulting repository and package. |

### Remaining work

- **Needs more evidence.** Slow disks and large, unrelated files may still exhaust the existing deadline. The 512 KiB and 8 MiB fixtures used sparse files, so the results do not establish throughput on slow storage.
- **Not worth changing in this pass.** Replacing the canonical file admission checks or pooling worker state would change the trust and cancellation model. This follow-up preserves both.

## Verification receipt

| Command | Result |
| --- | --- |
| `node --test tests/*.test.mjs`, Node 22.23.4 at baseline | 41 passed, zero skipped. |
| `node --test tests/*.test.mjs`, Node 22.23.4 at the product revision | 43 passed, zero skipped. |
| `node --test --test-name-pattern='distinct verification&#124;failed Eval batch&#124;older receipt&#124;indexed spec' tests/integration.test.mjs` | Four focused regressions passed. |
| `node scripts/performance-followup.mjs <baseline> <kujo> <eval> 7 <candidate>` | Passed. Dense fixture projection SHA-256 matched exactly. The first fixture setup hit local ENOSPC and was replaced by sparse files for both compared revisions. |
| `node scripts/performance-followup.mjs <baseline> <kujo> <eval> 0 <candidate> 8192` | Passed. All 36 criteria verified in both revisions in every measured run. |
| `node --check` on `src/*.mjs`, `scripts/*.mjs` and `tests/*.mjs`, `bash -n bin/kujo-kiro scripts/package.sh`, and `git diff --check` | Passed. |
| `npm run package` and `(cd dist && shasum -a 256 -c SHA256SUMS)` | Passed. |
| `node scripts/demo.mjs <kujo> <eval>` from the extracted product archive | Passed, including stale evidence detection, failed bytes and reverification. |
