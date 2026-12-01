# Run Kujo Abilities from Kiro

Install the spec bridge as usual. Add the optional Ability profile when you want Kiro to call more canonical tools.

```sh
git clone https://github.com/kujolang/kujo-cmd.git /absolute/path/to/kujo-cmd
git -C /absolute/path/to/kujo-cmd checkout --detach f2c35c2d1fbbae8f26da85372e5288333b9f3058

./bin/kujo-kiro install --workspace /absolute/project --kujo "$(command -v kujo)" \
  --ability-adapter /absolute/path/to/kujo-cmd \
  --ability-sources /absolute/path/to/kujo-repos --ability-profile full
```

The adapter's code and catalogs are checked against the reviewed CMD revision. Kujo's canonical projects live beneath the operator's source directory. A project that is absent from that directory stays unavailable. The source directory is trusted operator configuration. Pin its checkouts before production use. The profile and its private approval state are tied to the registered workspace. Changing the profile leaves prior receipts intact. Set `--ability-profile off` to revoke it.

The profiles follow CMD's `essentials`, `review`, `ship`, and `full` inventory. The full profile defines runtime bindings for all 82 audited Ability IDs and seven Kiro-specific factory operations. It uses four compact tool schemas regardless of the profile. The original inventory remains available for discovery alongside the installed profile.

## Plan, approve and run

1. Use `kujo_ability_list` to find the installed Ability and `kujo_ability_inspect` to read its canonical schema and effects.
2. Give `kujo_ability_plan` a request with `id`, a unique `invocation`, and `input`. For file-backed operations the plan contains input hashes. Save the exact request JSON locally for approval.
3. For an effectful call, review it at a terminal. Kujo prints the inputs and asks for explicit approval.

```sh
./bin/kujo-kiro ability-approve --binding /absolute/private/binding.json \
  --request /absolute/request.json --plan-digest REVIEWED_DIGEST
```

4. Pass the same request, `planDigest`, and `approvalId` to `kujo_ability_execute`. Kiro's own tool approval still applies. For a read-only Ability, pass the request alone.
5. Inspect the returned receipt summary. Use `ability-receipt --binding PATH --id RECEIPT` for full diagnostics locally. Receipt logs and approval state are under the workspace's private `abilities/` directory.

Changing the request or a hashed input invalidates the approval. Approvals expire and are spent once. Keyed operations return retained evidence for an identical replay. Kiro cancellation and Ctrl-C in the terminal reach the executing Ability. The worker has up to three seconds to stop, clean up and record its result before forced termination. Inspect the local receipt and canonical artifacts after an interrupted run, especially if the worker was forcibly stopped. The input file list covers named file inputs, while the tools still use their own rules for referenced files, repositories, services, and containers. Review those dependencies when approving a workflow. The local execution boundary trusts your installed source checkouts and the OS user that runs them.

## Workflows and isolation

- **Dispatch.** Validate and run a workspace workflow through the canonical engine. Kujo Kiro passes workspace-relative workflow and output paths to Dispatch and leaves its internal approval gates in place. If Dispatch requires a source directory, use its standard workspace layout at `examples/research-report/sources/`. List runs and inspect a paused checkpoint before issuing a decision. The decision requires one-time approval and the exact run, step, event, decision and revision returned by Dispatch. The recorded state must match a private Kiro Ability receipt. Use canonical Dispatch for database-backed runs, external runs or recovery. Check the Dispatch run status separately from the invocation receipt. Source checkout and provider configuration determine which workflows can execute. The adapter strips inherited credentials and supplies no paid provider configuration.
- **Loop Engineering.** Provide `--loop-workcell-image sha256:IMAGE_ID` for an installed local Docker image that includes Bash and the selected gates’ toolchain. Use a private Kiro state directory mounted by the local engine. The plan binds the exact configuration and committed Git revision. Workcell runs the canonical harness in a disposable snapshot with network access disabled and exports the summary, ledger and blockers. The original repository stays outside the container. The private Kiro receipt records the Workcell evidence location. Set `--loop-workcell-image off` to disable the binding.
- **Workcell.** The full profile adds validate, inspect, doctor and run. Use a clean Git fixture and a working local Docker or Podman engine. The Kiro run binding accepts the local v1 definition with network off, a read-only root, a pre-existing image, no secrets or host integrations, and a bounded timeout. For a dedicated rootless engine, reinstall with `--workcell-docker-socket /absolute/path/to/docker.sock`. The socket must belong to the operator and live outside the project. Selecting a different socket renews the approval scope. Pass `--workcell-docker-socket off` to restore default engine discovery. Use the upstream receipt, manifest, recovery, and verification commands to assess execution.
- **Kujo source.** The runtime bindings check, lint, format and run Kujo files and provide language-server diagnostics and completions. The source run uses Kujo's untrusted mode and grants no host-effect capabilities. Runtime receipts wrap permissive upstream result schemas in an object for this transport.
- **MCP core.** With local `mcp` and `ability` sources installed, the full profile can scan bounded workspace metadata and validate a generated MCP manifest. Validation reads the manifest without executing its tools.
- **Foreman.** Install the local `kujo-foreman` source. Change analysis reads committed Git objects without using the project’s Git configuration to run the diff. Verification planning lists checks for a workspace directory. The execute binding runs the single-file Kujo static check. Run project test commands through Workcell. The repair binding applies Foreman's canonical documentation typo rule to a private candidate and retains the candidate receipt. Release judgment evaluates the supplied evidence and labels it `caller_supplied`. Establish the provenance of that evidence before using the judgment in a release gate. The local test uses Foreman revision `f7544c1fabd2e08ebcf858f3915a251fc52ee48f`. [Foreman source](https://github.com/robertdevore/kujo-foreman/tree/f7544c1fabd2e08ebcf858f3915a251fc52ee48f)
- **Source review.** Install `kujo-opencode` at `d3d6b2ccb69d53e90ca6b3821c2fc46e171b0370`. Kiro reuses its pinned check, lint, formatting preview and execution preview code. Results include exit codes or file fingerprints without sharing source excerpts. Previewing a snapshot does not start the program. After separate approval, execute a reviewed run snapshot in Kujo untrusted mode. Test snapshots require Workcell.
- **Starters.** The same pinned OpenCode source previews, creates and inspects canonical script, fixture-agent, API and MCP starters. API and MCP require the component files listed in OpenCode's pinned inventory. Use the private preview receipt to review file contents. Approve creation with the exact `creation_input` returned by the preview. The generator writes a new directory and leaves dependency installation and program startup to the operator. The local test covers the script starter.
- **RunLedger.** Correlate a workspace receipt with a Watchdog trace or Eval run. The plan includes the record checksum. If it changes before launch, inspect the stored record and obtain fresh approval for any further update. Correlation preserves the recorded run status and verdict.
- **Offline knowledge.** With local `rag` and pinned OpenCode sources, preview a corpus, approve indexing, and inspect its freshness before querying. Query excerpts stay in the private receipt. Recovery requires approval over the current local journal.
- **MCP scaffolds and agent smoke.** OpenCode can preview and generate a local unregistered scaffold. The Hermes compatibility binding produces the profile-only output. The Agents SDK binding runs canonical offline examples with a separate approval.
- **Other tools.** Eval, RunLedger, ShipCheck, Casefile, Concord, Lens, Muzzle, RAG, PackWrite, Howl and the rest of the CMD profile run through their canonical tools when installed. Browser and service operations keep their own dependencies and approvals. The [matrix](../manifests/abilities.json) marks which of the audited contracts have bindings.

## Agents and collaboration

Install a registry agent with `--agent-registry /absolute/kujo-agents --agents chain.code-reviewer`. A comma-separated list or `team:PACKAGE` selects more profiles. The installer rejects a selection whose required capabilities, workflows or permission limits cannot be mapped. Each generated Kiro agent exposes read-only tools and reports unsupported canonical tool selectors, model tiers, handoff enforcement, and chain rules. The registry's prompt and handoff contract remain attached for review. User-edited profiles remain user-owned.

For Kiro-native review delegation, select General Commander and its specialists in the same installation and pass `--delegate-to chain.code-reviewer` (or a comma-separated list). The commander can ask Kiro to start only those named subagents. Specialists have no delegation tool. Kiro manages the model and permission prompts. On signed-in Kiro CLI, the named review subagent started after a one-time approval. The reviewer retrieved a fixture receipt and returned the verified criterion result.

Agent Collaboration uses its canonical local SQLite workspace. Enroll the roster with its operator CLI first. Register its read-side MCP server with `--collaboration /absolute/agent-collaboration --collaboration-db /absolute/private-db-directory --collaboration-workspace WORKSPACE_ID`. The server exposes roster and delivery status only. Slack, Matrix, external messages and collaboration writes follow the canonical operator workflows. [Kiro custom agents](https://kiro.dev/docs/custom-agents/configuration-reference/) · [Kiro permission rules](https://kiro.dev/docs/permissions/)

## Factories

Software Factory provides a separate canonical MCP server. Use `--software-factory /absolute/software-factory` after installing its dependencies. The default server exposes discovery, mission planning, status and evidence. Run `factory-draft --binding PATH --spec SPEC` in a terminal to derive a reviewed mission input from numbered criteria. Pass `--pack /absolute/sealed-pack.json` for the application route. Run the canonical `factory_validate_workflow` tool to check admission.

For controlled submission, provide your own private, expiring canonical `--factory-grant PATH` and `--factory-actions prepare,submit,cancel,request-approval` or a narrower action list. The Software Factory controller owns the launch, cancellation, progress and source-bound release evidence. Grants and tools are separate from Kiro's approvals. The signed-in mission execution flow still needs a qualified provider and execution environment.

WebOps, Publishing House, Product Launch and VideoOps have fixed CLI bindings in the full Ability profile. The WebOps run explicitly selects `fixture` or `live`. Publishing, Product Launch and WebOps expose their native verification command. The VideoOps binding uses its documented run command. Inspect the schemas before approval. Their own controller setup, credentials and execution evidence apply. The WebOps fixture completed real crawl and browser checks and passed artifact verification. Set `--factory-browser-cache /absolute/path/to/ms-playwright` to select a browser cache outside the workspace. Live provider-backed runs remain unqualified.

Disable individual connectors with `--software-factory off` or `--collaboration off`. Clearing Software Factory control with `--factory-grant off` restores its read-only server.


## Optional service file

Use `--ability-services /absolute/private/services.json` with the full profile. Store the file outside the workspace with mode `0600`. Include only the service objects you want to enable. Each supports an origin and optional `token` and `audience`. Gateway also requires an `allow` list of canonical Ability IDs.

```json
{
  "gateway": { "origin": "http://127.0.0.1:7701", "allow": ["kujo.example.read"] },
  "leash": { "origin": "https://leash.example" },
  "watchdog": { "origin": "http://127.0.0.1:7700" }
}
```

Remote origins require HTTPS. Gateway calls and Leash submissions require one-time operator approval. The service still owns its own approval and authorization. Watchdog reads reject proxy and model routes. Inspect detail through the local receipt. Remove bindings with `--ability-services off`.
