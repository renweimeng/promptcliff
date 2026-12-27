import { writeFileSync } from 'node:fs'
import { settings } from '../fix.js'
import { shareCard } from './share.js'
import { css } from './styles.js'
import { mount } from './interaction.js'

const literal = (value) =>
  JSON.stringify(value).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e').replaceAll('&', '\\u0026')
const chrome = `<header><nav class="spread wrap"><div class="row"><div class="brand"><svg viewBox="0 0 44 32" aria-hidden="true"><path d="M2 16H10L16 4L24 29L32 12H42" stroke="#70e2b7" stroke-linejoin="round" stroke-linecap="round" stroke-width="3.5" fill="none"/></svg>promptcliff</div><i class="divider desktop"></i><span class="subtle desktop">Context diagnostics</span></div><div class="row"><span class="privacy"><i data-icon="lock"></i><span class="desktop">On device</span></span><button id="share" class="primary"><i data-icon="share"></i>Share card</button></div></nav></header>
<main class="wrap">
  <div class="intro spread"><div class="row"><h1>Prompt cache</h1><span class="pill" id="mode"></span></div><div id="scope" class="tags subtle"></div></div>
  <section class="kpis" id="kpis" aria-label="Scan summary"></section>
  <section class="main">
    <article class="panel graph">
      <div class="spread graph-head"><h2>Request timeline</h2><select id="trace" aria-label="Select session"></select></div>
      <div class="legend"><span><i class="dot" style="background:var(--green)"></i>Cache read</span><span><i class="dot" style="background:var(--yellow)"></i>Cache write</span><span><i class="dot" style="background:var(--red)"></i>Uncached input</span><span><i class="dot" style="background:var(--blue)"></i>Output</span><span><i style="width:16px;border-top:2px dashed #e6e8ed"></i>Hit rate</span></div>
      <div class="plot" id="plot" tabindex="0" role="group" aria-label="Token composition and hit rate. Use arrow keys to inspect requests."></div>
      <div class="graph-foot spread"><div class="tags"><span class="key"><i class="dot" style="border-radius:50%;background:var(--red)"></i>Unexpected</span><span class="key"><i class="dot" style="border-radius:50%;background:#99b5f2"></i>Expected</span><span id="axisnote"></span></div><div class="row"><button id="prev" class="iconbtn" aria-label="Previous request"><i data-icon="left"></i></button><span class="mono" id="position"></span><button id="next" class="iconbtn" aria-label="Next request"><i data-icon="right"></i></button></div></div>
    </article>
    <aside class="panel diagnosis" id="details" aria-live="polite"></aside>
  </section>
  <section class="lower">
    <article class="panel"><div class="spread"><h2>Visible context</h2><span class="small mono">o200k_base · sample</span></div><div id="flame"></div><div id="evidence" class="small"></div></article>
    <article class="panel"><div class="spread"><h2>Cache events</h2><select class="smallbtn" id="filter" aria-label="Filter cache events"><option value="all">All events</option><option value="unexpected">Unexpected</option><option value="expected">Expected</option><option value="uncertain">Uncertain</option></select></div><div class="events" id="events"></div></article>
  </section>
  <details class="panel hot"><summary>Output hotspots <span id="hotcount" class="pill"></span></summary><div id="hotspots" class="events"></div></details>
  <footer><details id="scan"><summary>Scan details</summary><div id="notes"></div></details><span>Local report · API list prices · Use Share card to hide file names</span></footer>
</main>
<dialog id="config" aria-labelledby="config-title"><div class="spread"><h2 id="config-title">Claude Code settings</h2><button data-close class="iconbtn" aria-label="Close settings"><i data-icon="close"></i></button></div><pre id="snippet" tabindex="0"></pre><p class="small" id="config-note"></p><div class="row" style="margin-top:14px"><button id="copy" class="primary">Copy JSON</button><span role="status" id="copy-state" class="small"></span></div></dialog>`

function exportActions() {
  const byId = (name) => document.getElementById(name)
  const save = (blob, ext) => {
    const link = document.createElement('a')
    const url = URL.createObjectURL(blob)
    link.download = 'promptcliff-share.' + ext
    link.href = url
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  const svg = () =>
    new Blob([new XMLSerializer().serializeToString(document.querySelector('.art svg'))], {
      type: 'image/svg+xml;charset=utf-8',
    })
  byId('svg').onclick = () => save(svg(), 'svg')
  byId('png').onclick = async () => {
    const url = URL.createObjectURL(svg())
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 2400
      canvas.height = 1260
      canvas.getContext('2d').drawImage(image, 0, 0, 2400, 1260)
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw Error()
      save(blob, 'png')
    } catch {
      byId('export-note').textContent = 'Could not create PNG. Use SVG in this browser.'
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  document
    .querySelectorAll('[data-close]')
    .forEach((b) => (b.onclick = () => b.closest('dialog').close()))
}

export function render(report, redact = false) {
  const card = `<div class="spread"><h2 id="card-title">Share card</h2>${redact ? '' : '<button class="iconbtn" data-close aria-label="Close card">×</button>'}</div>
    <div class="art">${shareCard(report)}</div>
    <div class="spread sharefoot"><span class="small" id="export-note">Aggregates only · No file names, identifiers or conversation text</span><div class="row export"><button id="svg">Save SVG</button><button class="primary" id="png">Save PNG</button></div></div>`
  // A redacted file has no hidden diagnostic payload or settings, even in view-source.
  const content = redact
    ? `<main class="share">${card}</main>`
    : `${chrome}<dialog id="card" aria-labelledby="card-title">${card}</dialog>`
  const init = redact ? '' : `(${mount.toString()})(${literal(report)},${literal(settings)});`
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src blob: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><title>promptcliff · ${redact ? 'Share card' : 'Prompt cache'}</title>
<style>${css}</style></head><body>${content}<script>${init}(${exportActions.toString()})();</script></body></html>`
}

export function writeReport(name, r, redact) {
  if (!/\.html?$/i.test(name)) throw Object.assign(new Error(), { code: 'BAD_EXTENSION' })
  writeFileSync(name, render(r, redact), { flag: 'wx', mode: 0o600 })
}
