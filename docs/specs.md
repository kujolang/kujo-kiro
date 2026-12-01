# Specifications and verification

The human-authored Kiro spec is authoritative. The bridge reads native Markdown under `.kiro/specs/<name>/`. It supports numbered `### Requirement 1` headings, a Markdown heading or bold `Acceptance Criteria` label, and numbered one-line criteria. Use comma-separated references such as `_Requirements: 1.1, 2.1_` in design sections and below numbered task checkboxes. Refer to the reported source lines for full text. Unrecognized Markdown, unnumbered criteria, and missing links require review. The bridge currently covers this numbered feature-spec convention. Bugfix spec formats and arbitrary Markdown are release gaps.

## Inspect and bind

1. Call `kujo_spec_status` with `{"spec":"pricing"}`. Each criterion reports a binding digest taken from its requirement text and ID. Each requirement reports its source path, task links, decision lines and evidence status.
2. Review the criterion and exact file it depends on. To bind a deterministic criterion, configure a private JSON file outside the project. Keep permission mode 0600. Only the operator can apply it through the installation command.
3. Preview the executable suite with `kujo_spec_contract`. Run `kujo_spec_verify` for current pending checks, or pass `requirement` to explicitly rerun that requirement. The terminal exposes the same checks through `verify`.
4. Inspect the returned receipt with `kujo_evidence` or CLI `evidence --id ID`. Read it alongside current status.

Example operator policy. Replace the digests with the reported binding digest and the SHA-256 of the independently approved expected bytes.

```json
{
  "pricing": {
    "1.1": {
      "kind": "file_sha256",
      "binding_sha256": "<reported binding digest>",
      "path": "output/price.txt",
      "expected": "<approved SHA-256>"
    },
    "2.1": {
      "kind": "executable_test",
      "binding_sha256": "<reported binding digest>"
    }
  }
}
```

The `file_sha256` kind executes a canonical Eval digest check. `executable_test`, `human_review`, `independent_review`, and `unverifiable` classify outstanding work. A bindings document expresses verification policy and contains no duplicate requirement prose. Use terminal `export-spec` to emit a canonical Kujo Spec draft for unambiguous, complete numbered criteria. It may include verbatim specification text because the export stays local. Source Markdown remains the place to edit criteria. Treat generated acceptance text as a contract for review. The emitted Eval suite is separate because the current Spec schema lacks a typed SHA-256 check.

## Traceability and freshness

Task checkbox progress and verification status are separate. States include `unimplemented`, `implemented_unverified`, `partially_verified`, `verification_failed`, `verification_stale`, `awaiting_approval`, `blocked`, and `verified`. A verified requirement has current, passing deterministic outcomes for every recognized criterion and a fully recognized criterion list. The check proves the operator-approved byte assertion for the declared artifact. Wider behavioral and implementation claims still need their own verification.

Requirement-level evidence includes a fingerprint of the requirement body, the policy, and declared artifact bytes. The preamble, design document and normalized task text contribute shared context. Toggling a checkbox changes implementation status. Edits to design and substantive task content conservatively stale linked evidence across the spec. Requirement text edits invalidate binding attestation for that requirement. Changed criterion IDs require manual rebinding. Verification with incomplete dependency information covers the explicit artifact only. Freshness is evaluated on demand with no persistent scanner. Concurrent source changes between translation and execution suppress evidence publication if fingerprints or observed digests differ. Identical file path and expected digest pairs share one canonical Eval check within a run. Each criterion keeps its own receipt entry. For larger sets of distinct paths, Kujo runs up to four isolated canonical Eval workers. A worker failure cancels the other batches, and verification publishes one complete receipt after all batches and the final observation succeed. Kujo independently rechecks the spec files and observed artifacts before publication. Verification rereads active receipts after it acquires the workspace verification lock. Final publication takes the configuration lock and rechecks the binding. If setup changed the binding or holds that lock, verification returns `binding_changed` and publishes no receipt.

Receipts remain on disk after invalidation. The receipt ID links the requirement to its result, workspace ID, source snapshot fingerprints, evaluator revision, and observed artifact digests. Checksums detect accidental modification. Kiro session IDs, source revision and native host task execution are outside this evidence model.

## Examples

From the source checkout with trusted Kujo and Eval installed:

```sh
node scripts/demo.mjs "$(command -v kujo)" /absolute/path/to/eval
```

- **A. Spec to verification.** The disposable pricing fixture carries functional, accessibility and performance requirements. Its checked pricing task starts unverified, then its approved artifact passes Eval. No model is used. [Recorded evidence](evidence/spec-demo.json)
- **B. False completion.** The script writes the wrong price with the checkbox still checked. Verification fails and retains the failed receipt. [Recorded evidence](evidence/spec-demo.json)
- **C. Specification change.** The script revises the criterion, observes the stale binding, and reapplies reviewed policy. Selective re-verification restores the pricing result. [Recorded evidence](evidence/spec-demo.json)
- **D. Independent review.** The fixture demonstrates a review classification and outstanding work. Install the optional named Kiro reviewer to exercise live independent review after signing in. Native review execution and receipts remain unqualified.
- **E. Isolated execution.** Use the full Ability profile to inspect or launch an approved, offline Workcell definition. Inspection and policy rejection passed locally. Container execution requires a ready engine.
- **F. Software Factory mission.** Use terminal `factory-draft` to derive a reviewed mission from a supported spec. The canonical Software Factory connector passed local admission. The execution demo requires its configured provider, engine and grant.
- **G. Release readiness.** Configure the optional review gateway, then execute `kujo.shipcheck.repository.scan` through it. The recorded scan ran and returned a blocked product gate because the pricing fixture lacks release controls. A successful release-gate fixture is outstanding. [Recorded evidence](evidence/review-gateway.json)
- **H. IDE and CLI continuity.** The shared binding and receipt identifiers are host-independent. Cross-host proof requires qualifying a signed-in session on both hosts against the same fixture.
