---
name: kujo-evidence
description: Inspect Kujo capability availability and recorded evidence before concluding work.
---
Use kujo_catalog_discover and kujo_catalog_inspect for the relevant capability.
Use Kujo Spec for explicit contracts and Kujo Eval for reviewed executable checks.
Use Workcell for an isolated implementation when available, and Dispatch for a
reviewed workflow that needs orchestration. Obtain the applicable runtime and
host approvals before starting execution. Seek independent review for criteria
that require judgment. Retrieve existing evidence by ID and report blocked or
stale criteria. When an optional workspace review server is available, inspect
its ShipCheck gate and its receipt separately before preparing a release.
