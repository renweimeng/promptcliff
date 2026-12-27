# Data minimization

These three prefixes came from local JSONL histories, selected for snapshot freezes and message fragmentation. The two Claude Code files are distinct main and subagent traces. Each spans the first 30 message IDs or counter rows of the selected prefix. Only protocol enums, standard model labels when recognized, relative times shifted to an artificial epoch, usage counters and local ordinal placeholders remain. The Codex model label is opaque. Nonstandard tool names collapse to Other. All arguments, text, output bodies and original identifiers are removed. No output-size or duplicate-content claims can be drawn from these fixtures.

Separate hand-constructed unit inputs exercise malformed data and boundary cases only. The CLI never substitutes fixtures for missing local history.
