import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { scan } from '../src/scan.js'
import { writeReport } from '../src/view/html.js'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch({ headless: true })
const capture = process.argv.includes('--capture')
const problems = []
const temp = mkdtempSync(resolve(tmpdir(), 'promptcliff-browser-'))
const input = process.argv.includes('--use-preview') ? 'docs' : temp
const open = async (file, width, height, scale = 1) => {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: scale,
    offline: true,
  })
  page.setDefaultTimeout(4000)
  page.on('pageerror', (e) => problems.push('script ' + e.name + ' ' + e.message.slice(0, 120)))
  page.on('console', (msg) => {
    if (msg.type() === 'error') problems.push('console ' + msg.text().slice(0, 100))
  })
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) problems.push('external request')
  })
  await page.goto(pathToFileURL(resolve(file)).href)
  await page.evaluate(() => document.fonts.ready)
  return page
}
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
try {
  if (input === temp) {
    const data = scan({ paths: ['test/data'] })
    writeReport(resolve(temp, 'preview.html'), data, false)
    writeReport(resolve(temp, 'share.html'), data, true)
  }
  console.log('Offline Chromium', browser.version())
  const p = await open(resolve(input, 'preview.html'), 1440, 1020, 2)
  if (problems.length) throw Error('Rendering failed')
  const expected = await p.locator('#position').textContent()
  const size = await p.locator('main').boundingBox()
  console.log('Desktop', size.width, size.height, 'overflow', await overflow(p), 'initial', expected)
  if (capture) await p.screenshot({ path: 'docs/preview-dashboard.png', fullPage: true })
  assert.equal(await overflow(p), 0)
  assert.equal(await p.locator('.kpi').count(), 4)
  assert.ok((await p.locator('#plot rect[data-i]').count()) > 1)
  assert.equal(await p.locator('#notes').isVisible(), false)
  await p.locator('#scan summary').click()
  assert.match(await p.locator('#notes').innerText(), /Idle threshold/)
  await p.locator('#scan summary').click()
  assert.match(await p.locator('#trace option:checked').textContent(), /#\d+ · \d+ requests/)
  assert.match(await p.locator('#details').innerText(), /Up to \$|Under \$|Unpriced/)
  await p.locator('#prev').click()
  assert.notEqual(await p.locator('#position').textContent(), expected)
  await p.locator('#plot').focus()
  await p.keyboard.press('ArrowRight')
  assert.equal(await p.locator('#position').textContent(), expected)
  await p.locator('#plot rect[data-i]').first().click()
  assert.notEqual(await p.locator('#position').textContent(), expected)
  await p.locator('#trace').selectOption({ index: 0 })
  await p.locator('#filter').selectOption('expected')
  assert.ok((await p.locator('.event').count()) > 0)
  await p.locator('.event').first().click()
  assert.match(await p.locator('#details').textContent(), /Expected rebuild/)
  for (const k of ['hooks', 'permissions']) {
    await p.locator('[data-fix="' + k + '"]').click()
    const code = JSON.parse(await p.locator('#snippet').textContent())
    assert.ok(code[k])
    await p.locator('#copy').click()
    await p.waitForFunction(() => document.getElementById('copy-state').textContent.length > 0)
    console.log('Copy', k, await p.locator('#copy-state').textContent())
    await p.locator('#config [data-close]').click()
  }
  await p.locator('.hot summary').click()
  if (await p.locator('#hotspots button:enabled').count()) {
    const target = p.locator('#hotspots button:enabled').first()
    const turn = await target.getAttribute('data-turn')
    await target.click()
    assert.equal(await p.locator('#position').textContent(), '#' + turn)
  }
  await p.locator('#share').click()
  for (const ext of ['svg', 'png']) {
    const [d] = await Promise.all([p.waitForEvent('download'), p.locator('#' + ext).click()])
    const buf = readFileSync(await d.path())
    if (ext === 'svg') {
      assert.doesNotMatch(buf.toString(), /file_path|tool_use_id|timestamp|\/Users\/|\/home\/|<script/i)
      assert.match(buf.toString(), /<svg/)
    } else {
      assert.equal(buf.readUInt32BE(16), 2400)
      assert.equal(buf.readUInt32BE(20), 1260)
    }
    console.log('Saved', ext, buf.length, 'bytes')
  }
  await p.close()
  const card = await open(resolve(input, 'share.html'), 1300, 780, 2)
  assert.equal(await card.locator('#trace').count(), 0)
  assert.equal(await card.locator('.art svg').count(), 1)
  if (capture) await card.locator('.art svg').screenshot({ path: 'docs/preview-share-card.png' })
  await card.close()
  for (const width of [320, 390, 768, 1024, 1280]) {
    const m = await open(resolve(input, 'preview.html'), width, 860)
    const diff = await overflow(m)
    console.log('Viewport', width, 'overflow', diff)
    if (capture && width === 390) await m.screenshot({ path: 'docs/preview-mobile.png', fullPage: true })
    assert.equal(diff, 0)
    const shareButton = await m.locator('#share').boundingBox()
    assert.ok(shareButton.x + shareButton.width <= width - 10, 'header action stays inside the gutter')
    await m.locator('#share').click()
    const clipped = await m.locator('#card').evaluate((el) => el.scrollWidth > el.clientWidth + 1)
    assert.equal(clipped, false)
    await m.locator('#card [data-close]').click()
    await m.close()
  }
  assert.deepEqual(problems, [])
  console.log('No console errors or network requests.')
} finally {
  if (problems.length) console.log(problems)
  rmSync(temp, { recursive: true, force: true })
  await browser.close()
}
