# Walkthrough evidence

Product revision `8817fad29214c4f1d58b7a5a50179b6c474939a0`. This edit uses synthetic pricing data and omits account details, local paths, and raw signed-in logs.

- [Walkthrough projection](walkthrough.json) links the completed native Kiro MCP events to the original synthetic receipt. The projection takes results and check metadata from the [native qualification](../../../docs/evidence/native-qualification.json).
- [Pricing demo run](pricing-demo-run.json) contains three local receipts with checksums, source fingerprints and criterion-level outcomes. The deterministic demo script produced this output on November 30, 2026.
- [Release qualification](../../../docs/evidence/release-qualification.json) records the separately verified CLI delegation, Workcell, WebOps fixture and example ShipCheck gate. A delegation that reads a passing receipt does not rerun the criterion. The WebOps fixture stopped at approval.
- The edited views show the relevant recorded output. The install command uses example paths. The Kiro IDE is outside the demonstrated path.
- The `hook` entry in the local pricing script is the direct CLI hook-check result. Native Kiro hook delivery was outside this recording.

## Pronunciation check

The direct IPA take caused the opening cue to sound like “Keto.” Offline Whisper tiny.en transcribed all three opening mentions that way. After the speech script switched to “Keer-oh,” the same test transcribed all eight mentions with an R. The install cue yielded “Curo” three times, the spec cue yielded “cure-o,” and the verification and delegation cues each yielded “Kiro” twice. The delivered captions spell all eight as “Kiro.”
