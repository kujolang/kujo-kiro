# Kujo Kiro

Kujo Kiro connects Kiro specifications to locally executable acceptance checks and inspectable evidence. It lets you see which requirements a task addresses and whether the available evidence is current. It works with ordinary repositories and does not require a Kujo service account.

**0.1.0 is a local release candidate.** Offline verification passed. See the [delivery report](docs/delivery.md) for tested Kiro versions and outstanding release gates.

## Install a workspace

Use a trusted local copy of this package, Node.js 22 or newer, and [Kujo 1.10.0](https://github.com/kujolang/kujo/releases/tag/v1.10.0).

```sh
./bin/kujo-kiro install --workspace /absolute/path/to/project --kujo "$(command -v kujo)"
```

Open that project in Kiro, review the workspace trust and MCP prompts, and connect the `kujo-kiro` server. Use `kujo_doctor` to check the connection. Ask Kiro to call `kujo_spec_status` for an existing folder under `.kiro/specs`. In IDE, import the `power/` directory as a custom Power. CLI V3 can import the same directory with `kiro-cli powers install /absolute/path/to/kujo-kiro/power`.

- [Configuration, Kiro IDE and CLI, and troubleshooting](docs/operations.md)
- [Spec translation, verification, and examples](docs/specs.md)
- [Architecture and platform audit](docs/audit.md)
- [Capability reference and matrix](docs/capabilities.md)
- [Security and approvals](SECURITY.md)
- [Development, testing, artifacts, and release](docs/release.md)
- [Delivery report and evidence](docs/delivery.md)

MIT. [License](LICENSE)
