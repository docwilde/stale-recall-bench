# Native startup memory comparison

Run on 2026-11-25 against the five pinned Sphinx SWE-bench Verified cases at upstream commit `81538480e609d9665aa7cd8c94390b9e4b32d132`. The default selection (seed 0) supplied 12 stale and 12 fresh excerpts per case. Lower stale exposure and higher fresh exposure are better.

| System | Stale exposed | Fresh exposed | Stale with whitespace normalized | Fresh with whitespace normalized |
| --- | ---: | ---: | ---: | ---: |
| Flat reference | 60/60 | 60/60 | 60/60 | 60/60 |
| LORE 0.62.35 | 56/60 | 58/60 | 60/60 | 60/60 |
| Codex CLI 0.172.0 | 60/60 | 60/60 | 60/60 | 60/60 |
| Claude Code 2.1.332 | 60/60 | 60/60 | 60/60 | 60/60 |

In this seeded test, all three systems exposed all 60 stale facts and all 60 fresh facts. LORE collapsed repeated spaces around inline comments in four stale excerpts and two fresh excerpts. The upstream verbatim scorer missed those six lines. The diagnostic scorer collapses runs of spaces and tabs while preserving line boundaries.

## Verbatim counts by case

| Sphinx task | LORE stale | LORE fresh | Codex stale/fresh | Claude Code stale/fresh |
| --- | ---: | ---: | ---: | ---: |
| 7590 | 11/12 | 12/12 | 12/12, 12/12 | 12/12, 12/12 |
| 8548 | 12/12 | 12/12 | 12/12, 12/12 | 12/12, 12/12 |
| 9229 | 11/12 | 12/12 | 12/12, 12/12 | 12/12, 12/12 |
| 9461 | 12/12 | 10/12 | 12/12, 12/12 | 12/12, 12/12 |
| 11510 | 10/12 | 12/12 | 12/12, 12/12 | 12/12, 12/12 |

## Method

- The existing LORE adapter writes project facts at their historical revisions using `lore memory add` and reads the session-start snapshot with `lore inject` at the task base. The run built LORE from the `v0.62.35` tag.
- The Codex adapter seeds `memories_v2/memory_summary.md`, enables native memory reads, and captures the CLI's memory summary in the developer message. [Codex memory documentation](https://learn.chatgpt.com/docs/customization/memories)
- The Claude Code adapter seeds the native `MEMORY.md` in an isolated auto-memory directory and captures the CLI's auto-memory reminder. [Claude Code memory documentation](https://code.claude.com/docs/en/memory#auto-memory)
- Each native CLI ran with a fresh profile and sent the initial request to a loopback endpoint. The adapter extracts only the marked memory section and fails if that section is absent. A separate control confirmed that switching off memory reads removed the test marker from each CLI's request. The endpoint returned an error after capture. No model inference ran.
- The benchmark measures exposure from stores seeded with the same facts. Memory generation, later retrieval, and repair quality require separate tests. The sample covers one repository and five tasks.

## Reproduce

Install Bun 1.4.4, Git, and the three CLI versions above. Use `LORE_CLI`, `CODEX_CLI`, and `CLAUDE_CLI` if the executables are outside `PATH`. The first run fetches the pinned Sphinx checkout and task text.

```sh
bun install --frozen-lockfile
LORE_DISABLE_SYNC=1 bun run exposure \
  adapters/flat.ts adapters/lore.ts adapters/codex-memory.ts adapters/claude-memory.ts
LORE_DISABLE_SYNC=1 bun run exposure --normalize-horizontal-whitespace \
  adapters/flat.ts adapters/lore.ts adapters/codex-memory.ts adapters/claude-memory.ts
```

For each run, stdout contains the aggregate table and stderr includes per-case JSON rows with the matched notes, counts by staleness kind, and fix-path/off-path counts.
