import assert from 'node:assert/strict'
import test from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { scan } from '../src/scan.js'
import { render, writeReport } from '../src/view/html.js'
import { shareCard } from '../src/view/share.js'
const cli = (...a) => spawnSync(process.execPath, ['bin/promptcliff.js', ...a], { encoding: 'utf8' })
const input = () => scan({ paths: ['test/data'], local: true })

test('serialized report escapes markup and redacted file omits the entire private payload', () => {
  const r = input()
  r.streams[0].hotspots.push({ file: '</script><script>PRIVATE_MARK</script>', bytes: 5, kind: 'Shell' })
  const html = render(r)
  assert.equal((html.match(/<script>/g) || []).length, 1)
  assert.match(html, /PRIVATE_MARK/)
  const share = render(r, true)
  for (const item of [
    r.streams[0].hint,
    'PRIVATE_MARK',
    'same_model_short_gap',
    '"streams":',
    '"samples":',
    'tool_response',
  ])
    assert.ok(!share.includes(item))
  assert.doesNotMatch(shareCard(r), /name=|sessionId|file_path|<script|href=/)
})
test('private outputs use exclusive file creation and do not overwrite', (t) => {
  const d = fs.mkdtempSync(join(tmpdir(), 'ctx-export-'))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  const p = join(d, 'view.html')
  writeReport(p, input(), false)
  if (process.platform !== 'win32') assert.equal(fs.statSync(p).mode & 0o077, 0)
  assert.throws(() => writeReport(p, input(), false), { code: 'EEXIST' })
  assert.throws(() => writeReport(join(d, 'view.txt'), input(), true), { code: 'BAD_EXTENSION' })
})
test('CLI rejects invalid flags without reflecting user-controlled values', () => {
  const result = cli('--PRIVATE-ARGUMENT')
  assert.equal(result.status, 1)
  assert.match(result.stderr, /unknown option/)
  assert.doesNotMatch(result.stderr, /PRIVATE-ARGUMENT/)
  const summary = cli('--path', 'test/data', '--redact', '--json')
  assert.equal(summary.status, 0)
  assert.equal(JSON.parse(summary.stdout).redacted, true)
  assert.equal(JSON.parse(summary.stdout).streams, undefined)
})
test('empty inputs can still render without fake findings', () => {
  const r = scan({ paths: ['test/missing'] })
  assert.equal(r.summary.requests, 0)
  assert.match(shareCard(r), /No unexpected drop/)
  assert.doesNotThrow(() => render(r))
})

test('save notices distinguish private HTML from a share-only file', (t) => {
  const d = fs.mkdtempSync(join(tmpdir(), 'promptcliff-labels-'))
  t.after(() => fs.rmSync(d, { recursive: true, force: true }))
  const local = cli('--path', 'test/data', '--html', join(d, 'local.html'))
  const share = cli('--path', 'test/data', '--html', join(d, 'share.html'), '--redact')
  assert.equal(local.status, 0)
  assert.equal(share.status, 0)
  assert.match(local.stdout, /PRIVATE HTML/)
  assert.doesNotMatch(local.stdout, /REDACTED/)
  assert.match(share.stdout, /REDACTED/)
  assert.doesNotMatch(share.stdout, /PRIVATE HTML/)
})
