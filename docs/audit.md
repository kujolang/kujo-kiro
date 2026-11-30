# Reference audit and architecture

Scope evaluated on 2026-11-30. The committed machine-readable matrix is in [manifests](../manifests). The inventory extractor rescans pinned Git trees, including canonical Ability packs and the agent, workflow and skill inventories. Its denominator is the deduplicated Ability ID union under the audited source revisions. It excludes host-specific Pi operations, agents, skills, workflows and factories, which appear separately. A catalog row is discoverable, with execution parity counted separately.

| Reference | Architecture and lessons for Kiro |
| --- | --- |
| [Grok Build / Cursor](https://github.com/kujolang/kujo-cursor) | One implementation and installation identity. The native plugin and project registration share a six-tool stdio gateway, Kujo workers, profile-based catalog, pinned runtime/dependency verification, operator workspace binding and local receipts. Reuse that gateway for review and ShipCheck. Its metadata and successful execution are separate states. Its global root binding and effectful execution are open gates. |
| [Hermes](https://github.com/kujolang/kujo-hermes) | Python native plugin, normalized execution plans and digest-bound approvals. The 51 historical Ability IDs are a parity flag. Command bindings and external prerequisites differ by host. |
| [Command Code](https://github.com/kujolang/kujo-cmd) | Native mod and profile-scoped Ability catalog. Setup adapters preserve provider and command approvals. Use `kujo-cmd` as the implementation source. `kujo-command` is a site checkout. |
| [OpenCode](https://github.com/kujolang/kujo-opencode) | JavaScript host plugin, canonical operation wrappers and receipts. Its source, service and knowledge catalogs help reconcile the inventory. |
| [Pi](https://github.com/kujolang/kujo-pi) | Native extensions, individual pack trust and effectful approval paths. Pi-specific operations are distinct from portable Abilities. |
| [Paperclip](https://github.com/kujolang/paperclip) | Host plugin plus UI and server workers with approved Eval runs and correlated history. Its native integration reflects Paperclip project/issue semantics. |
| [MCP](https://github.com/kujolang/mcp) | Kujo HTTP framework, canonical schemas, guarded projection and optional application-owned gateway bridge. A public catalog is discovery infrastructure. Privileged service execution requires the application's principal, approval and audit policy. |
| [Agent Registry](https://github.com/kujolang/kujo-agents) | Registry plus agent manifests with capability filters, permission tiers, handoff contracts and teams. Translation requires an enforceable host mapping for each constraint. |
| Agent Collaboration | Local transports and installation contracts, with separately configured Slack, Linear and other connectors. Keep external effects out of local discovery. |
| Factories | Software, WebOps, VideoOps, Publishing House and Product Launch have repositories, examples and workflows. The audited organization and local repositories had no standalone Support, Bug Triage, Intelligence, QA or Maintenance Factory release. Individual agent roles and workflow recipes do not establish factory availability. |

## Kiro platform

Documentation baseline is IDE 1.5.49 and CLI V3 (3.7.0 changelog, 3.8.0 stable download manifest). Versions actually exercised appear in the verification record.

| Surface | IDE | CLI V3 | Integration decision |
| --- | --- | --- | --- |
| Specs | Native workflows and task UI | Native spec workflows | Read `requirements.md`, `design.md` and `tasks.md` from `.kiro/specs`. Markdown is human-authored. Use explicit IDs for reliable links and preserve incomplete links. |
| MCP | Workspace/user config | Workspace/user/agent config and workspace trust | stdio using explicit workspace registration, both hosts. Keep approvals at their existing host defaults. |
| Agent Plugins / Powers | Native | Native on V3 | Skills-first discovery. Workspace binding and machine-specific executable paths are configured separately. |
| Steering / Skills | Native | Native with differing resource inheritance | Optional manual steering and explicit skills. |
| Hooks | Standalone JSON and editor | Standalone JSON and inline agent hooks | Optional, standalone deterministic read-only pre/post-task commands. File, session and tool triggers exist with version-specific details. Separate lifecycle evidence from execution evidence. |
| Agents | Native custom agents | Native V3 JSON, with legacy migration | The registry carries Kujo permission tiers and handoffs. Kiro has no documented direct mapping for arbitrary Kujo tiers, delegated policy or Chain of Command. Keep native agent execution gated. |
| Background | Host workflows, sessions and hooks | V3 workflows, sessions and hooks | Synchronous bounded calls and no host session impersonation. Host workflow cancellation is independent of the integration. |
| Distribution | Local/GitHub/GitLab Power and curated registry | Power installation in V3 | Local distribution candidate with the standard Agent Plugins format. The older `POWER.md` remains legacy. No editor extension API required. |

Official references: [specs](https://kiro.dev/docs/specs/), [feature specs](https://kiro.dev/docs/specs/feature-specs/), [MCP configuration](https://kiro.dev/docs/mcp/configuration/), [configuration scopes](https://kiro.dev/docs/cli/chat/configuration/), [permissions](https://kiro.dev/docs/permissions/), [hooks](https://kiro.dev/docs/hooks/), [hook triggers](https://kiro.dev/docs/hooks/types/), [steering](https://kiro.dev/docs/steering/), [custom agents](https://kiro.dev/docs/custom-agents/configuration-reference/), [Powers](https://kiro.dev/docs/powers/create/), [installing Powers](https://kiro.dev/docs/powers/installation/), [IDE changelog](https://kiro.dev/changelog/ide/), [CLI changelog](https://kiro.dev/changelog/cli/), [stable CLI download manifest](https://prod.download.cli.kiro.dev/stable/latest/manifest.json).

## Acceptance conditions

The host adapter binds one operator-selected workspace, uses structured stdin, imposes byte and time limits, and supplies no inherited credentials to workers. Kujo parses specs and compiles explicit verification bindings. Effects remain opt-in and have separate evidence. A checked task without evidence remains unverified. Selective freshness is based on requirement text, declared files and binding identity, with conservative shared design/task invalidation. Release requires independently observed host registration and invocation evidence for every supported host and scope.
