// USD per million tokens, standard public API rates. No subscription or invoice inference.
// https://developers.openai.com/api/docs/models/gpt-5.4
// https://developers.openai.com/api/docs/models/gpt-5.5
// https://platform.claude.com/docs/en/about-claude/pricing
export const AS_OF = '2026-12-26'
const rates = new Map()
function rate(names, input, read, short = null, long = null) {
  for (const key of names) rates.set(key, { input, read, short, long })
}
rate(['gpt-5.4', 'gpt-5.4-2026-03-05'], 2.5, 0.25)
rate(['gpt-5.5', 'gpt-5.5-2026-04-23'], 5, 0.5)
rate(
  ['claude-opus-4-5', 'claude-opus-4-6', 'claude-opus-4-7', 'claude-opus-4-8', 'claude-opus-5'],
  5,
  0.5,
  6.25,
  10,
)
rate(['claude-opus-5-5', 'claude-opus-5-6'], 4, 0.2, 5, 8)
rate(['claude-sonnet-4-5', 'claude-sonnet-4-6'], 3, 0.3, 3.75, 6)
rate(['claude-sonnet-5'], 2, 0.2, 2.5, 4)
rate(['claude-sonnet-5-5', 'claude-sonnet-5-6'], 2, 0.1, 2.5, 4)
rate(['claude-fable-5-1', 'claude-mythos-5-1'], 10, 0.25, 12.5, 20)
rate(['claude-fable-5-2', 'claude-mythos-5-2'], 8, 0.2, 10, 16)

export function modelKey(raw) {
  return typeof raw === 'string' ? raw.replace(/-(?:20\d\d-?\d\d-?\d\d)$/, '') : ''
}

export function assumedShort(row) {
  return (
    !!row.write &&
    !row.short &&
    !row.long &&
    (!!rates.get(modelKey(row.model))?.short || modelKey(row.model) === 'claude-haiku-5-5')
  )
}

// Upper bound for a counterfactual limited to the observed drop. Assign the most
// expensive eligible input first. Missing write splits get a labelled 5-minute scenario.
export function bound(row, tokens, longContext = false) {
  const model = modelKey(row.model)
  let r = rates.get(model)
  if (model === 'claude-haiku-5-5')
    r =
      row.input <= 100000
        ? { input: 0.1, read: 0.01, short: 0.125, long: 0.2 }
        : { input: 0.5, read: 0.05, short: 0.625, long: 1 }
  if (!r || row.unknownTier || (longContext && !r.short)) return null
  const short = row.write && !row.short && !row.long ? row.write : row.short
  if (row.write && (!r.short || short + row.long !== row.write)) return null
  const n = Math.min(row.long, tokens)
  const m = Math.min(short, tokens - n)
  const price = n * (r.long - r.read) + m * (r.short - r.read) + (tokens - n - m) * (r.input - r.read)
  return Number((price / 1e6).toFixed(9))
}
