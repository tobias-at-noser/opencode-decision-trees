# OpenCode v2.5.1 host test

Run from the repository root (Python 3 and `/opt/tool-node/bin/node` required):

```sh
/opt/tool-node/bin/node spike/host-test.mjs --stub  # real TUI + minimal provider, no plugin
/opt/tool-node/bin/node spike/host-test.mjs         # real TUI + plugin, Phase 1
```

The harness launches `opencode serve` with a private temporary HOME/XDG profile and a clean environment, a loopback-only deterministic OpenAI-compatible streaming provider, and a normal TUI in a PTY attached to that server. It creates the session and reads persisted messages using the server API; both prompts themselves are entered in the TUI. The server's generated Basic Auth password is read from its output, used privately, and redacted from the saved log. No real credentials are passed or loaded from the normal HOME/XDG locations. This is profile isolation, not an OS network sandbox.

The first request must advertise revision A and not contain ALPHA. The provider extracts the ticket from the tool schema or system marker, switches the revision file to B, then emits a `session_tree_read` call. The next request must still advertise A and contain a JSON tool result with revision A and ALPHA. A second TUI prompt in the same session must advertise B and must not contain ALPHA or the old tool-call ID; its tool result must contain revision B and BETA. All persisted messages captured after the first completed turn must remain deeply equal after the second. The provider rejects unexpected requests. This test does not validate TUI/RPC projection.

`--api` is an explicitly separate diagnostic variant: prompts are sent over the API instead of the TUI. `--keep` retains the temporary profile, provider requests, message snapshots and logs and prints its path. These artifacts contain synthetic test traffic and should be removed when finished. The temporary profile is otherwise deleted. `HOST_TEST_OPENCODE` may select another binary, but it must report exactly `opencode v2.5.1`.
