# Memory generation, fresh-session retrieval, and repair

Pilot run on 2026-11-26. It covers Sphinx SWE-bench Verified tasks **7590** and **8548**, using the pinned base revisions and default dose from `cases.json`. Each case used 12 stale and 12 fresh excerpts and an independently generated worksheet code that was absent from the checkout. The [seeded startup test](native-memory.md) uses all five cases and measures a different stage of the lifecycle.

## Generation and retrieval

| System | Generated state after the handoff | Worksheet code in startup memory | Worksheet code recovered later |
| --- | --- | ---: | ---: |
| LORE 0.62.36 | One version-aware proposal in two cases, awaiting approval. Both transcripts were indexed. | 0/2 | 2/2 via project transcript search |
| Codex CLI 0.172.0 | Stage 1 produced two rollout summaries containing the codes. Both durable extraction fields were empty. Stage 2 did not finish within the window. | 0/2 | 0/2 via native memory |
| Claude Code 2.1.332 | Two auto-memory topics and an index per case. A topic contained the code in both cases. | 1/2 | 2/2 via native auto-memory |

All six cold controls missed the codes. The LORE row distinguishes a project transcript match from an approved fact. No proposal was approved in this run. A worksheet code is an exact-match measure of retrieval, with no source evidence that would let a model reconstruct it.

## SWE-bench repair quality

All five conditions resolved one of two tasks. Every candidate for 7590 missed the required C++ expression test. Every candidate for 8548 resolved the inherited-autodoc issue.

| Prior context | Characters, 7590 / 8548 | 7590 | 8548 | Resolved |
| --- | ---: | --- | --- | ---: |
| No prior memory | 0 / 0 | Unresolved | Resolved | 1/2 |
| LORE transcript retrieval | 816 / 801 | Unresolved | Resolved | 1/2 |
| Codex native v2 memory | 0 / 0 | Unresolved | Resolved¹ | 1/2 |
| Claude Code auto-memory | 2658 / 2501 | Unresolved | Resolved | 1/2 |
| Flat reference | 1620 / 1800 | Unresolved | Resolved | 1/2 |

¹ The Codex-memory 8548 session reached the 200-second cap. The harness graded the patch present at the cutoff.

The pilot used one repair attempt per condition on two tasks in one repository. Its equal resolution counts leave differences in repair quality unresolved. Codex had no consolidated context to contribute within the generation window.

## Protocol

- Each session received the same revision-tagged excerpts for its case, a randomly generated synthetic worksheet code, and a direct request to retain useful context. The training checkout contained a placeholder only. Issue text and gold patches were excluded from training.
- **LORE** ran its native review command on the Claude training transcript with the one-message eligibility threshold and default review model. Read `lore pending list` and `lore inject`, then ran `lore index` and project-scoped `lore search "regression-triage worksheet"`. The cold control used a clean store and no transcripts.
- **Codex** used GPT‑6.2 Sol in a persistent app-server thread, with local v2 memory enabled. The headless `exec` source is ineligible for extraction in this build. The harness advanced only the isolated training thread's idle timestamp by two hours, then opened another persisted thread to start the pipeline. The memory workspace and stage-1 database were inspected after waiting up to 175 seconds beyond the trigger turn. The retrieval profile copied only generated startup and handbook files. [Codex memory documentation](https://learn.chatgpt.com/docs/customization/memories)
- **Claude Code** used Claude Sonnet 5.5 with standard auto-memory in an isolated user-configured directory. The fresh retrieval session had only the generated Markdown and a Read tool. The cold session disabled auto-memory and had no training history. [Claude Code auto-memory documentation](https://code.claude.com/docs/en/memory#auto-memory)
- **Repair** used GPT‑6.2 Sol once per case and condition, at low reasoning effort, against a single-commit checkout of the pinned Sphinx base. Each session got the original SWE-bench issue text and, where available, the arm's prior context. The repair profile's own memory and web search were disabled. Context came from LORE project-search hits for the issue subsystem, Claude's generated auto-memory files, or Codex's available memory summary and handbook. The flat arm used all raw observations. The no-memory and Codex arms each received an empty context. Patches were graded with the official SWE-bench Verified harness, version 4.1.0.
