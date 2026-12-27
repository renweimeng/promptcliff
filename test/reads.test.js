import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shellRead, safeName, staticCommand } from '../src/reads.js'
import { Tools } from '../src/tools.js'
import { publicSummary, redactedTerminal } from '../src/privacy.js'
import { scan } from '../src/scan.js'

test('literal file ranges and quoted operands only', () => {
  for (const input of [
    'sed -n "1,50p" "a b.js"',
    "head -n 40 'a b.js'",
    'tail -25 -- source.js',
    'nl -ba source.js',
    "nl -ba 'a b.js' | sed -n '1,3p'",
    'cat "quoted file"',
  ])
    assert.ok(shellRead(input), input)
  for (const input of [
    'rm test',
    'cat one two',
    'cat file | sh',
    'cat $(whoami)',
    'cat $VAR',
    'head -n 2 abc; echo test',
    'cat "not closed',
    'cat *.js',
    'sed -i x y',
    'tail -f path',
  ])
    assert.equal(shellRead(input), null)
  assert.equal(staticCommand('await tools.exec_command({cmd:"head -2 src.js"})'), 'head -2 src.js')
  assert.equal(staticCommand('await tools.exec_command({cmd:dynamic})'), null)
  assert.equal(safeName('data/sample.js'), 'sample.js')
  assert.equal(safeName('data/private.pem'), null)
})
test('matching ranges, updated output and local-only label controls', () => {
  for (const local of [false, true]) {
    const t = new Tools({ left: 20000 }, local)
    for (const [i, range] of ['1,2', '1,2', '1,2', '1,4'].entries()) {
      t.call('c' + i, 'Bash', { command: `sed -n '${range}p' "src/a b.js"` })
      t.result('c' + i, i > 1 ? 'rev2' : 'rev1')
    }
    assert.deepEqual([t.stats.repeats, t.stats.changed], [1, 1])
    assert.equal(JSON.stringify(t.finish()).includes('a b.js'), local)
  }
})
test('share projection excludes local fields and detailed timeline even if present', () => {
  const r = scan({ paths: ['test/data'], local: true })
  r.streams[0].hint = 'PRIVATE_MARKER'
  r.summary.tools.byKind.PRIVATE_MARKER = { count: 2 }
  const result = JSON.stringify(publicSummary(r)) + redactedTerminal(r)
  for (const word of [
    'PRIVATE_MARKER',
    'streams',
    'hotspots',
    'file_path',
    'agentId',
    'byKind',
    'timestamp',
    'readGroup',
  ])
    assert.ok(!result.includes(word))
})
