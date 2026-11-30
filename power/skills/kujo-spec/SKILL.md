---
name: kujo-spec
description: Trace numbered Kiro requirements to tasks, deterministic checks, and local evidence.
---
Use kujo_spec_status on the selected specification. Preserve the native requirements,
design, and tasks files. Consult the originating document for each requirement.
Use explicit requirement references in design and tasks. Review all criteria and
their intended verification methods with the operator. Use kujo_spec_contract to
inspect deterministic bindings. Offer kujo_spec_verify where the operator has
configured verification. Treat unchecked, stale, blocked, or unbound criteria as
outstanding. Use the local receipt ID when reporting a verification result.
