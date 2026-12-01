# Kujo Kiro performance hardening

Date: 2026-12-01

## Repository and baseline

| Item | Recorded value |
| --- | --- |
| Repository and branch | `kujolang/kujo-kiro`, `main` |
| Starting revision | `123831cbb4c4415690ce63586b4a936cfb2f1741` |
| Verified implementation | `22ec2e40c4917f464716c55138193fae0c4794d3` |
| Purpose | Local spec verification, evidence, catalog and canonical Ability access through Kiro and the terminal. |
| Platform | macOS Darwin 25.6.0 x64, Intel i7-9750H, Node 22.23.4 and Kujo 1.10.0. |
| Dependencies | Pinned Eval and Kujo CMD. Full-profile cases use the existing local canonical source checkouts. |
| Baseline tests | 36 passed, zero skipped. |

The starting tree was clean. The harness uses temporary workspaces, canonical local tools, and synthetic specs. It exercises the real stdio server. Signed-in host sessions, the promotional demo, external providers, and ecosystem changes were outside this pass.

## Findings and changes

| ID | Priority | Area | Finding and evidence | Change and verification | Status |
| --- | --- | --- | --- | --- | --- |
| P1 | P1 | Canonical Eval | Each criterion rehashed its artifact independently, including duplicate path and digest pairs. The supported 72-criterion shared-artifact fixture hit the worker deadline. | Evaluate each exact pair once per run and keep separate per-criterion receipts. Tests check identical and conflicting expected digests. | Fixed |
| P2 | P1 | Evidence verification | The final observation reran the Markdown parser, policy matching, draft generation, and link indexing before deciding if the same inputs changed. | Keep an independent final read of the full three-file source fingerprint and all observed artifact digests. Tests change the spec and the artifact after Eval and check that neither publishes evidence. | Fixed |
| P3 | P1 | Spec parsing | Every requirement scanned every design and task reference. Ordinary prose triggered several unnecessary regex checks. | Index references by requirement in one scan and prefilter possible Markdown tokens. Regression coverage checks source order, repeated references, and fenced content. | Fixed |
| P4 | P2 | Draft projection | Status, contract, and verification built a canonical export draft that those public operations discarded. | Generate the draft for explicit export and factory-draft operations. The existing export test and pricing fixture pass. | Fixed |
| P5 | P1 | Receipt history | Status and verification scheduled filesystem reads serially even though history validates independent immutable receipts. | Read eight receipts at a time. Process results and failures in the established order. Test tampering in a later batch and preserve lookup across every retained receipt. | Fixed |
| P6 | P1 | Catalog | Repeating a discovery or inspection request started Kujo and parsed the installed catalog again. | Cache only small successful public responses in the current stdio session. Check file identity and invalidate on ordinary installed file replacement. Tests cover replacement, symlink rejection, detached returned objects, and exact page totals. | Fixed |
| P7 | P2 | Catalog paging | Discovery constructed and retained every matching projected row to return at most 20 results. | Count all matches and build only the requested page. Preserve ordering, totals, and the end-of-list offset. | Fixed |
| P8 | P1 | Full Ability profile | Listing and inspecting tools loaded execution handlers and repeatedly probed the same source paths. Adapter pins were read sequentially. | Validate pins with parallel reads. Reuse source availability only within the current invocation and defer execution setup. The full-profile inventory and approval suite use the same canonical fixture. | Fixed |
| P9 | P2 | Startup cost | Core workspace and CLI entry points eagerly loaded the optional Ability graph and its lock file. | Load it when an Ability operation or installation option needs it. Core and full-profile entry points pass. The fresh-process CLI comparison preserved the exact help output and did not establish a general startup speedup. | Fixed |

## Performance and efficiency

Two pairs compared the same local workloads with reversed execution order. Each stdio session ran one warm-up and seven measured calls per ordinary workload. The table reports medians and ranges across 14 calls per revision. The separate fresh-process CLI comparison alternated seven recorded launches per revision after warm-up and checked exact help text equality.

| Workload | Baseline ms, median (range) | Hardened ms, median (range) |
| --- | ---: | ---: |
| Repeated catalog lookup | 79.5 (57.0–115.3) | 5.2 (4.0–6.1) |
| Distinct catalog pages | 76.5 (56.8–107.2) | 80.7 (75.3–89.2) |
| Status with 1 receipt | 62.1 (44.7–80.8) | 76.9 (67.4–105.3) |
| Status with 200 receipts | 202.3 (151.6–342.0) | 133.7 (105.2–320.9) |
| Status with 36 requirements and 200 receipts | 408.1 (294.8–501.2) | 335.9 (299.7–401.6) |
| 6 checks sharing one 8 MiB artifact | 1,802.1 (1,383.6–2,699.3) | 794.6 (729.4–958.3) |
| Full-profile Ability listing | 499.6 (395.7–1,086.5) | 489.0 (345.9–1,012.4) |
| Fresh CLI process, `--help` | 246.9 (228.1–513.0) | 247.1 (228.5–308.0) |

The 72-criterion shared-artifact workload timed out in both baseline sessions after 8.38–8.53 seconds of wall time. It verified all criteria in both hardened sessions in 0.85–1.08 seconds with the same worker deadline. A fresh status operation still pays the Kujo process startup cost. Small status, distinct catalog pages, full-profile listing, and CLI startup showed overlapping timing ranges across runs. The reference indexing and deferred setup reduce repeated work in the source, while these distributions limit claims about whole-call latency. [Raw measurements](../evidence/performance-20261201.json)

The catalog cache carries at most 16 serialized responses of at most 16 KiB each. The maximum serialized payload budget is 256 KiB, separate from V8 object and string overhead. Receipt reads can overlap within one batch and remain bounded. Ability workers still validate their pin set and fresh authority. Mutable workspace snapshots, policy decisions, and execution outcomes are never served from the catalog cache.

The full-profile registration serialized 5,053 bytes in both revisions. Discovery still returns pages of at most 20 and dedicated inspection for detailed definitions. Evidence receipt history and approval semantics are retained. The spec worker can omit unused internal draft text without removing public fields. Token use, process RSS, and live-IDE latency were not measured.

## Trust, compatibility and coverage

- **Phases 0–2:** Inspected current source, entry points, module graph, test fixtures, baseline archive, and profile implementation. Kept the previous correctness hardening and its test gates.
- **Phases 3–6:** Reproduced hot paths with accumulated evidence and a near-limit requirement count. Measured stdio rounds and schema bytes. Inspected catalog progression, per-call subprocess cost, response volume, replay setup, and unnecessary draft generation.
- **Phases 7–10:** Preserved bounds, path admission, canonical Eval outcomes, digest ordering, immutable evidence and publication locks. The new final-observation regression covers both changed inputs. Cache entries represent public static catalog results only.
- **Phases 11–13:** Retained existing dependency pins and package format. Added five behavioral cases to the existing suite. The standalone harness asserts useful results and avoids timing thresholds in CI.
- **Phases 14–16:** Documented invalidation, the shared Eval behavior, and reproducible workloads. Retained standalone exports, the original small benchmark, all profiles and tools, and the editable film.
- **Phases 17–18:** Implemented the changes above and ran the baseline, full suite, individual workloads, and packaged smoke checks below.

Public CLI commands, tools, response schemas, policy bindings, evidence formats, config, and environment variables use their existing contracts. Digests and source line links retain their original meaning. Distinct path and expected digest pairs are still checked separately. An edited or removed receipt still affects the next status request. Every authorization and execution worker admits its current local sources.

## Cross-repository follow-ups and remaining work

- **P0:** The final offline checks found no introduced correctness regressions.
- **P1:** A workload with many distinct 8 MiB artifacts still performs independent filesystem checks. The shared-artifact benchmark does not establish its deadline behavior.
- **P2:** Full profile calls still start separate Ability workers. Any persistent-worker proposal would need new isolation, cancellation, and source admission conformance. Current improvements require no change to CMD or Eval.
- **Needs more evidence:** A separate Kujo runtime microbenchmark could isolate the cost of repeated persistent array appends. Local source inspection shows copy-on-write behavior, and this pass retained language semantics.
- **Not worth changing:** Keep both MCP result representations for host compatibility, and preserve private evidence retention instead of dropping older receipts to make status faster.

## Verification receipt

| Command | Result |
| --- | --- |
| `node --test tests/*.test.mjs` at baseline, Node 22.23.4 | 36 passed, zero skipped. |
| `node --test tests/*.test.mjs` at the implementation revision, Node 22.23.4 | 41 passed, zero skipped. |
| `node --test --test-name-pattern='shared Eval&#124;final observation&#124;indexed spec&#124;catalog pagination&#124;older receipt&#124;local Kujo Spec export&#124;MCP registers' tests/integration.test.mjs`, Node 26.12.1 | Seven focused cases passed. |
| `node --check` on `src/*.mjs`, `scripts/*.mjs` and `tests/*.mjs` | Passed. |
| `bash -n bin/kujo-kiro scripts/package.sh` and `git diff --check` | Passed. |
| `node scripts/performance.mjs <checkout> <kujo> <eval> <sources> 7` | Two pairs and two stress observations per revision. Baseline stress timeouts were reproduced. The hardened sessions verified all checks. |
| `npm run package` and `(cd dist && shasum -a 256 -c SHA256SUMS)` | Passed. The implementation archive was 148,489 bytes. The comparable baseline archive was 144,163 bytes. The difference includes new benchmark and regression code. |
| `node scripts/demo.mjs <kujo> <eval>` from the extracted archive | Passed. The workflow observed verified, stale, failed, and reverified states. |
