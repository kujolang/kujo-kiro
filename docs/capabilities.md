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

## Applicable ecosystem areas

| Area | Integration status |
| --- | --- |
| Spec / Eval | Local Spec draft export and canonical Eval byte assertions. Command, network, generated tests, arbitrary external result ingestion, formal integration and independent-review attestations are open. |
| ShipCheck / PatchBrief / ChangeBucket | Optional unmodified upstream gateway. Three canonical execution bindings passed the local protocol probe. ShipCheck's fixture gate reported failure. |
| Dispatch / Workcell / Workflows / runtime / providers | Kujo runtime powers the bridge. Catalog includes orchestration and workflow sources. Workcell isolation and Dispatch execution, providers, cancellation, retry, replay and workflow planning remain canonical operator workflows outside Kiro. The bridge bounds and cancels its own local workers. |
| RunLedger / Casefile / Lens / Agent Black Box | Discoverable sources and contracts; the current bridge stores its own tightly scoped verification receipts. Separate integrations for execution history, browser runs, replay and failure bundles are open. |
| Muzzle / Watchdog / Concord / governance | Discoverable. The integration enforces its own bindings and protocol bounds. Canonical workflow policies, provider monitoring, delegated limits and policy receipts are open. |
| Agent Registry / Chain of Command / collaboration | Agent and team source inventory. Team install, translated agent policy, delegated execution and cross-platform collaboration are open. |
| RAG / PackWrite / Howl / knowledge | Discoverable canonical operations. Index and artifact mutation, provider calls and execution bindings are open. |
| Factories | The five existing manifests are discoverable with entry points. Mission creation, approval and execution are outside current binding. Planned additional factories were not found in the audited sources. |

A row counted as catalog coverage is not automatically executable. The matrix labels optional upstream execution explicitly and retains historical Hermes IDs without implying their host permissions carry over.
