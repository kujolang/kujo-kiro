---
name: kujo-workflows
description: Plan and run installed Kujo Abilities, Dispatch workflows, and isolated Workcell tasks.
---
Ask kujo_ability_list which capabilities the operator enabled. Inspect the exact
Ability schema and its effects before planning. Use Dispatch for a reviewed
multi-step workflow and Workcell when a Git task needs a local container
boundary. Use kujo_ability_plan for the request and have the operator approve
the matching digest in a terminal before an effectful operation. Dispatch has
its own approval gates. Report the receipt and product verdict separately.
