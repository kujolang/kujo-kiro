# Development and release

Use Node.js 22 or newer, Python 3.10 or newer for the inventory refresh, and the Kujo 1.10.0 runtime. No npm dependencies are needed. Use the committed canonical Eval revision documented in [operations](operations.md).

```sh
KUJO_BIN="$(command -v kujo)" KUJO_EVAL=/absolute/eval npm test
node scripts/demo.mjs "$(command -v kujo)" /absolute/eval
python3 scripts/refresh-inventory.py /absolute/kujo-repos
npm run package
(cd dist && shasum -a 256 -c SHA256SUMS)
```

The release archive is derived from committed source at HEAD. `dist/` is local build output. CI runs the offline suite and packages a checksum-verified candidate. It does not publish to a registry. Verify locally in a signed-in Kiro workspace using the `kujo_doctor`, `kujo_spec_status`, `kujo_spec_verify`, and `kujo_evidence` sequence. Record exact host version and approval behavior. Run the optional hooks and check that the native tasks retain their original state. Compare the receipt ID between hosts. Run with a disposable fixture and use the configured Kiro profile only after authorization for any paid calls.

A scoped release may cover the verified CLI workflow when the release notes state which host capabilities still need qualification. Before a broader launch, complete native IDE and CLI qualification, independently review the security and capability matrices, and resolve or scope out outstanding product gates with the launch owner. A compatible Git repository can host the Agent Plugins directory. Public listing, repository publication, registry submission, release creation, and the Remember announcement require operator authorization. [Kiro Power install channels](https://kiro.dev/docs/powers/installation/)

## v0.2.0 scope

The tagged build covers the Kiro CLI workflow recorded in the [integration status](integration-status.md). The IDE, native hooks, and live provider-backed factory missions remain open qualification gates. Versioning the integration changes the verification fingerprint. Earlier receipts remain readable, and a fresh run establishes current evidence.

## Draft listing and website copy

**Kujo Kiro** adds executable acceptance evidence to Kiro specifications. Inspect requirements and implementation tasks in the same repository, run approved local checks, and find stale evidence after a specification changes. Kujo Kiro uses Kiro's supported workspace MCP registration and an optional Power.

## Draft December 2 Remember announcement

Kujo Kiro is a local integration for developers who want to see what verifies a Kiro specification. Kujo links numbered requirements to implementation tasks and approved acceptance checks. Change the specification or checked artifact and Kujo shows which evidence is stale. The release candidate supports local verification and evidence inspection. Check the delivery report for host qualification and the supported capability scope.
