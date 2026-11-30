# Installation and operation

## IDE and CLI

The installer registers a project-local stdio MCP server in `.kiro/settings/mcp.json`. Use an absolute workspace and a stable package location outside the project. The binding prints its private configuration and evidence paths. Use the same install command for an upgrade. Install a new package at a stable path, run its installer against the existing workspace, and reconnect the server in Kiro.

In the IDE, open the workspace MCP settings from the Command Palette and enable Kujo on that workspace after reviewing Kiro's trust prompts. Use the Powers panel to import `power/` from a folder. In CLI V3, start the CLI in the bound workspace and confirm trust interactively. Use `/mcp` in a signed-in session to check registration. Use `kiro-cli powers install /absolute/path/to/power` for optional skills. The Power carries two focused skills. The workspace installer supplies the absolute launcher, so the Power can stay portable and load only its instructions.

Workspace settings and native tools are [documented by Kiro](https://kiro.dev/docs/mcp/configuration/). Account and organization policies can restrict MCP tools. See [configuration scopes](https://kiro.dev/docs/cli/chat/configuration/) and [workspace permissions](https://kiro.dev/docs/permissions/).

| Option | Function |
| --- | --- |
| `--workspace PATH` | Operator-selected local checkout, using physical directory identity. |
| `--kujo PATH` | Trusted Kujo 1.10.0 executable. Required on first install. |
| `--eval PATH` | Checkout of canonical Eval revision `aadd932ed46a6a78eb4d5ee51bddc46ebe0ed9d2`. Both imported source files are checksum verified. |
| `--policy PATH` | Owner-only JSON file outside the workspace with reviewed criterion bindings. Each application replaces the workspace's private binding map. Use an empty JSON object to clear verification bindings. |
| `--state-directory PATH` | Existing operator-owned mode-0700 directory outside the workspace. Default state is `~/.kujo-kiro/`. Use the same override for install and uninstall. |
| `--steering verification,accountability` | Independently install two manual steering files. Repeated installs update matching managed files. |
| `--hook PreTaskExecution,PostTaskExecution,PostFileSave,PostFileCreate --spec FOLDER` | Independently install selected read-only hooks for the named specification. |
| `--review-gateway PATH` | Explicitly register the trusted upstream Grok Build launcher, prepared separately. |

The installer keeps unrelated server entries and refuses conflicts with a pre-existing registration or local asset edits. Adding an option later enables it. Omission preserves previously selected options. Remove and reinstall the integration to narrow the installed asset set. Kiro keeps user-level configuration and agent permissions under its own settings. Before committing project settings, exclude the machine-local registration with its absolute paths.

## Steering and hooks

Enable the verification and accountability steering files independently. They are manually included guidance. Kiro permissions and the private workspace binding enforce runtime access.

Hooks run a fixed, bounded, read-only local status operation and print aggregate requirement states with the origin `kiro_hook_observation`. File hooks match the three native Markdown paths for the selected spec. Hooks create zero evidence files and issue zero model calls. The four trigger definitions use Kiro's standalone JSON format. Native event delivery remains a qualification gate. [Kiro hooks and supported triggers](https://kiro.dev/docs/hooks/types/)

## Optional repository review

Use an operator-trusted [Grok Build checkout at the reviewed revision](https://github.com/kujolang/kujo-cursor/tree/90fbd747ac78c3eeb161934b33de0db7a138b0ef).

```sh
/path/to/kujo-cursor/bin/kujo-cursor plan --ship
/path/to/kujo-cursor/bin/kujo-cursor setup --workspace /absolute/project --profile ship --ship
./bin/kujo-kiro install --workspace /absolute/project --review-gateway /path/to/kujo-cursor/bin/kujo-cursor
```

Setup may download pinned dependencies. With both servers installed, use the `kujo-review` namespace for upstream `kujo_inspect`, `kujo_execute`, and `kujo_receipts`. The same canonical implementation runs PatchBrief, ChangeBucket, and the optional ShipCheck metadata scan in the bound Git checkout. Check the scan gate separately from the invocation outcome. The upstream checkout and its state have their own upgrade and removal commands.

## Agents, collaboration, and factories

Search `kujo_catalog_discover` with kind `agent`, `workflow`, or `factory`, then use `kujo_catalog_inspect` for source paths and available entry points. Agent Registry permissions, handoff schemas, and Chain of Command relationships must be preserved by an adapter. Native custom-agent installation, team translation, delegated execution, and external collaboration are release gaps. Use each factory's canonical setup and documented mission contract for a separate, authorized run. The five checked-in factory descriptors give canonical package version, setup and source references. Factory submission, approvals and artifact retrieval from Kiro are release gaps.

## Removal and troubleshooting

Run `./bin/kujo-kiro uninstall --workspace /absolute/project`, including the custom state option if used. This disables the binding, removes owned MCP entries and unedited managed workspace assets, and preserves specs and evidence. Remove the optional Power through Kiro (CLI `kiro-cli powers uninstall kujo-kiro`). Upstream Grok setup remains independently owned.

- For missing tools, verify workspace trust, installed configuration, Node.js and Kujo. Run `bin/kujo-kiro doctor --binding PATH` directly for an offline check.
- If Eval is missing or modified, use a trusted checkout at the revision above. If a criterion changes, review the source again and update the policy digest.
- If a verification process is killed, a private `verify.lock` may remain. Confirm the old process ended before removing that lock and retrying.
- If setup is interrupted, rerun the same install command. If a configuration file conflicts, preserve the user modification and decide which registration should own the affected key.
- At the 256-receipt limit, archive older receipt files outside the active evidence directory before verifying again. Active status only searches retained evidence in that directory.
