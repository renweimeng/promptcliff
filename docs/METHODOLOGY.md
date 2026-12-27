# How to read a cliff

A cliff compares two metered records in one timeline. Logs can explain some drops. They cannot reveal the exact cached prefix, prove why it changed, measure model attention or reconstruct a private bill.

## From counters to comparisons

| Source | Input | Uncertainty handling |
|---|---|---|
| Codex | `input_tokens` already includes `cached_input_tokens`. Use consecutive `total_token_usage` deltas, with `last_token_usage` for a starting point or reset. | Ignore unchanged totals. Mark disagreements, aggregate-only deltas, resets and initial carry. A missing read count is unknown. |
| Claude Code | Sum ordinary input, cache creation and cache reads. Group assistant fragments by message ID within a segment and take the last valid usage. | Incomplete usage breaks continuity. Keep separate subagent timelines. A missing message ID reduces deduplication confidence. |

Weighted hit rate is the sum of cached reads divided by the sum of inputs with known cache counts. Counts include repeated context on successive requests. They do not measure the number of unique tokens in a conversation.

All three conditions must hold. The previous record read at least **2,048** cached tokens, reads dropped by **1,024** or more and hit rate fell by at least **40 percentage points**.

- **Expected** includes compaction, rollback, model changes and idle gaps above `--ttl-seconds` (default 300). The idle rule is a tunable heuristic. Providers have different [cache policies](https://developers.openai.com/api/docs/guides/prompt-caching/) and [lifetimes](https://platform.claude.com/docs/en/build-with-claude/prompt-caching).
- **Uncertain** takes precedence across a coverage gap, counter reset or aggregate record. Missing model or timing evidence also goes here unless an expected-rebuild signal is available.
- **Unexpected** means same model, short interval and no observed rebuild signal. Check for a changed prefix. An input reduction of 30% or more and a jump to an earlier parent are supporting clues only.

## What the dollar number means

For each priced event, compare **at most** `min(read drop, current input − current cached reads)` tokens against the same number at cache-read prices. Start with the most expensive eligible tokens. The upper endpoint adds the differences for long writes, short writes and ordinary input, in that order. Zero is possible. Only the priced subset is summed, with its coverage shown.

The [rate table](../src/pricing.js) is a 2026-12-26 standard USD API snapshot based on [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing), [GPT-5.4](https://developers.openai.com/api/docs/models/gpt-5.4) and [GPT-5.5](https://developers.openai.com/api/docs/models/gpt-5.5). Unknown models, uncertain drops, conflicting write splits, unsupported tiers and GPT timelines above 272,000 input tokens are left unpriced. Missing Claude write splits use the explicitly labelled `assumed_5m_ttl` scenario. Discounts, routing, taxes and subscriptions are outside this estimate.

## Text and tool evidence

Visible text uses a local `o200k_base` BPE proxy. Up to 12,288 UTF-16 units per block and 65,536 per file are sampled, rising to 1,048,576 per file with `--full`. Counts stay separate from provider metering. A large output is at least 16 KiB or 4,096 sampled tokens. The absence of a matching excerpt in the next three visible assistant blocks is weak evidence. A model can use content without quoting it.

Tool results are matched by call ID. Exact repeats require the same recognized operation, path, range and result digest. Changed output gets a separate count. Literal shell reads are parsed statically. No logged command runs. Unsupported wrappers and truncated results reduce recall. [Read rules](https://code.claude.com/docs/en/permissions) and the optional [PostToolUse hook](https://code.claude.com/docs/en/hooks) are suggestions. The hook keeps the first 10,000 and last 5,000 UTF-16 units only for eligible Bash output over 16,000 units. Missing flags, stderr, interruptions, images, background jobs and oversized hook payloads leave the response untouched.

## Coverage and privacy

Discovery checks `CODEX_HOME/sessions`, `CLAUDE_CONFIG_DIR/projects`, the usual `.codex/sessions` and `.claude/projects` locations and `.codex-*/sessions` beneath the current home. Explicit `--path` entries replace discovery. Only JSONL formats for these two clients are supported. No credentials, configuration edits or HTTP requests are needed during scanning.

Recent mode reads complete files or aligned tail windows. In both modes symbolic links, invalid UTF-8, malformed records and lines over 1 MiB are skipped and counted. Discovery stops at 50,000 entries and limits recursion. Very long traces are segmented to bound memory. Comparisons stop at segment boundaries. Full totals may cover more records than the detailed chart.

Private HTML can contain local labels. Share-only HTML has no embedded private report. Aggregated counts and the miniature chart can still reveal activity patterns. Check before sending.
