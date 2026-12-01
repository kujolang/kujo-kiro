# Capability reference

The [Ability matrix](../manifests/abilities.json) contains canonical IDs, schema variants, effect and permission metadata, sources, and Kiro dispositions. The [ecosystem catalog](../manifests/catalog.json) accounts for host extensions, factories, agents, skills and workflows. [Source revisions](../manifests/sources.json) make the audit reproducible. Catalog discover and inspect support the same stdio interface for IDE and CLI. Native signed-in qualification is tracked separately.

## Workspace server

| Tool | Input | Output and effects |
| --- | --- | --- |
| `kujo_doctor` | Empty object | Runtime and binding health and Eval revision; read-only. |
| `kujo_catalog_discover` | Optional `query`, `kind`, `offset` | Compact page, matching count, next offset and disposition; read-only. |
| `kujo_catalog_inspect` | `id` | Canonical contract or catalog row, side effects and source pointers; read-only. |
| `kujo_spec_status` | `spec`, optional `requirement` | Spec fingerprint, source references, requirement/task links, criteria states, stale bindings and receipt IDs; read-only. |
| `kujo_spec_contract` | `spec` | Reviewable canonical Eval-suite JSON and unresolved bindings; read-only. |
| `kujo_spec_verify` | `spec`, optional `requirement` | Checks pre-authorized by the operator. Writes one checksummed private evidence receipt. Available with configured Eval and policy. |
| `kujo_evidence` | Receipt `id` | Digest-verified record for the bound workspace; read-only. |

Validation errors return separate JSON-RPC or tool errors. Failed product checks produce inspectable evidence and a requirement failure. Malformed, cancelled, timed-out, conflicting or uncertain execution cannot publish a passing result. Trusted local transport and capability annotations apply throughout. Terminal-only `export-spec` emits a canonical Kujo Spec draft from supported Markdown.

The optional Ability profile registers `kujo_ability_list`, `kujo_ability_inspect`, `kujo_ability_plan` and `kujo_ability_execute`. The installed profile reports its actual availability. [Installation and approval guide](ability-profiles.md)

## Applicable ecosystem areas

| Area | Integration status |
| --- | --- |
| Spec / Eval | Local Spec draft export and canonical Eval byte assertions. Command, network, generated tests, arbitrary external result ingestion, formal integration and independent-review attestations are open. |
| ShipCheck / PatchBrief / ChangeBucket | Optional unmodified upstream gateway. Three canonical execution bindings passed the local protocol probe. ShipCheck's fixture gate reported failure. |
| Dispatch / Workcell / Workflows / runtime / providers | Canonical Dispatch validation, run listing, inspection and revision-bound decisions. Workcell doctor, validation, inspection and isolated execution bindings are present. A local Docker run passed canonical receipt and manifest verification. Provider and replay qualification remain open. |
| RunLedger / Casefile / Lens / Agent Black Box | CMD profiles include RunLedger, Casefile and Lens bindings. Browser and service checks require the canonical prerequisites. Black Box replay remains catalog-only. |
| Muzzle / Watchdog / Concord / governance | Available through installed CMD profiles with canonical effects and approval controls. The Workcell adapter applies an additional local isolation profile. |
| Agent Registry / Chain of Command / collaboration | Optional OBSERVE/PROPOSE custom-agent projection and explicit named native delegation. A local Collaboration connector reads scoped roster and delivery state. Native delegation and external collaboration execution remain unqualified. |
| Foreman / source review | Local verification planning, evidence judgment, source diagnostics summaries, formatting fingerprints and execution snapshot previews and approval-bound canonical starter creation. |
| MCP core | Bounded repository metadata and generated manifest checks reuse the canonical Kujo pack. |
| RAG / PackWrite / Howl / knowledge | Installed CMD profiles provide the canonical query, artifact and verification bindings. Effectful operations need approval. |
| Factories | The five existing factories have canonical connector or CLI bindings. Software Factory supports local mission drafting and canonical admission. Model-backed submission and cross-factory continuity remain unqualified. |

A row counted as catalog coverage is not automatically executable. The matrix labels optional upstream execution explicitly and retains historical Hermes IDs without implying their host permissions carry over.
