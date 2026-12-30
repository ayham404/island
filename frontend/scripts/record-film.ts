/**
 * Frame-exact recorder for the /film route.
 *
 * Every frame is rendered by seeking the film clock to frame / fps, then captured
 * losslessly from Chromium and encoded once with FFmpeg. No real-time capture,
 * no dropped or duplicated frames.
 *
 *   npm run build && npx vite preview --port 4180 --strictPort
 *   node scripts/record-film.ts video --out ~/ISLAND.mp4 --frames ~/frames
 *   node scripts/record-film.ts stills --times 2.2,12.9 --dir ~/stills [--size 1366x768]
 *   node scripts/record-film.ts sheet --out sheet.jpg --images a.png,b.png --labels "One|Two"
 */
import { chromium, type Browser, type CDPSession, type Page } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    url: { type: 'string', default: 'http://127.0.0.1:4180/film?capture' },
    out: { type: 'string' },
    frames: { type: 'string' },
    dir: { type: 'string' },
    fps: { type: 'string', default: '60' },
    workers: { type: 'string', default: '6' },
    size: { type: 'string', default: '1920x1080' },
    times: { type: 'string', default: '' },
    images: { type: 'string', default: '' },
    labels: { type: 'string', default: '' },
    title: { type: 'string', default: 'ISLAND · Product film' },
    crf: { type: 'string', default: '16' },
    ffmpeg: { type: 'string', default: 'ffmpeg' },
  },
})

const mode = positionals[0]
const [width, height] = values.size.split('x').map(Number) as [number, number]
const fps = Number(values.fps)

interface Worker { page: Page; cdp: CDPSession; errors: string[] }

async function open(browser: Browser): Promise<Worker> {
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 1, serviceWorkers: 'block', colorScheme: 'dark', reducedMotion: 'no-preference',
  })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('request', request => { if (new URL(request.url()).pathname.startsWith('/api/')) errors.push('API request: ' + request.url()) })
  await page.goto(values.url, { waitUntil: 'load' })
  await page.waitForFunction(() => window.__islandFilm !== undefined)
  await page.evaluate(() => window.__islandFilm!.ready)
  return { page, cdp: await context.newCDPSession(page), errors }
}

async function frame({ page, cdp }: Worker, seconds: number): Promise<Buffer> {
  await page.evaluate(time => window.__islandFilm!.seek(time), seconds)
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, captureBeyondViewport: false })
  return Buffer.from(data, 'base64')
}

function run(command: string, args: readonly string[]): Promise<void> {
  return new Promise((done, fail) => {
    const child = spawn(command, args, { stdio: ['ignore', 'inherit', 'inherit'] })
    child.on('error', fail)
    child.on('exit', code => code === 0 ? done() : fail(new Error(`${command} exited with ${code}`)))
  })
}

function launch() {
  return chromium.launch({ args: ['--force-color-profile=srgb', '--hide-scrollbars', '--disable-lcd-text', '--font-render-hinting=none'] })
}

async function video() {
  if (!values.out || !values.frames) throw new Error('video needs --out and --frames')
  const frames = resolve(values.frames)
  await rm(frames, { recursive: true, force: true })
  await mkdir(frames, { recursive: true })
  const browser = await launch()
  const workers = await Promise.all(Array.from({ length: Number(values.workers) }, () => open(browser)))
  const duration = await workers[0]!.page.evaluate(() => window.__islandFilm!.duration)
  const total = Math.round(duration * fps)
  const started = performance.now()
  let done = 0
  await Promise.all(workers.map(async (worker, w) => {
    for (let i = w; i < total; i += workers.length) {
      await writeFile(join(frames, `f${String(i).padStart(5, '0')}.png`), await frame(worker, i / fps))
      if (++done % 240 === 0) console.log(`${done}/${total} frames · ${((performance.now() - started) / 1000).toFixed(0)} s`)
    }
  }))
  const errors = workers.flatMap(worker => worker.errors)
  await browser.close()
  if (errors.length) throw new Error('The film reported errors:\n' + [...new Set(errors)].join('\n'))
  const written = (await readdir(frames)).filter(name => name.endsWith('.png')).length
  if (written !== total) throw new Error(`Expected ${total} frames, found ${written}`)
  console.log(`Rendered ${total} frames at ${fps} fps in ${((performance.now() - started) / 1000).toFixed(0)} s. Encoding…`)
  await run(values.ffmpeg, [
    '-y', '-hide_banner', '-loglevel', 'error', '-framerate', String(fps), '-i', join(frames, 'f%05d.png'),
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'slow', '-tune', 'animation', '-crf', values.crf, '-profile:v', 'high', '-level', '4.2',
    '-g', String(fps * 2), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-movflags', '+faststart', '-an', '-r', String(fps), resolve(values.out),
  ])
  console.log('Wrote ' + resolve(values.out))
}

async function stills() {
  if (!values.dir) throw new Error('stills needs --dir')
  const dir = resolve(values.dir)
  await mkdir(dir, { recursive: true })
  const browser = await launch()
  const worker = await open(browser)
  for (const time of values.times.split(',').map(Number)) {
    await writeFile(join(dir, `still-${width}-${time.toFixed(2).padStart(5, '0')}.png`), await frame(worker, time))
  }
  await browser.close()
  if (worker.errors.length) throw new Error(worker.errors.join('\n'))
}

/** A labelled grid of frames, rendered by Chromium with the film's own fonts. */
async function sheet() {
  if (!values.out) throw new Error('sheet needs --out')
  const images = values.images.split(',').filter(Boolean)
  const labels = values.labels.split('|')
  const sources = await Promise.all(images.map(async file => `data:image/png;base64,${(await readFile(file)).toString('base64')}`))
  const browser = await launch()
  const worker = await open(browser)
  const rows = Math.ceil(images.length / 3)
  const sheetHeight = 150 + rows * 430
  await worker.page.setViewportSize({ width: 1920, height: sheetHeight })
  await worker.page.evaluate(({ sources, labels, title }) => {
    const root = document.createElement('div')
    root.style.cssText = 'position:fixed;inset:0;z-index:10;background:#080F14;color:#F4F7F5;padding:56px 60px;font-family:Geist,sans-serif;box-sizing:border-box'
    const heading = document.createElement('h1')
    heading.textContent = title
    heading.style.cssText = 'margin:0 0 34px;font:700 44px "Archivo Condensed",sans-serif;letter-spacing:.02em'
    root.append(heading)
    const grid = document.createElement('div')
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:30px 30px'
    sources.forEach((src, i) => {
      const cell = document.createElement('figure')
      cell.style.cssText = 'margin:0'
      const image = document.createElement('img')
      image.src = src
      image.style.cssText = 'display:block;width:100%;border-radius:10px;border:1px solid rgba(244,247,245,.16)'
      const caption = document.createElement('figcaption')
      caption.textContent = labels[i] ?? ''
      caption.style.cssText = 'margin-top:12px;font:500 22px Geist,sans-serif;color:rgba(244,247,245,.78)'
      cell.append(image, caption)
      grid.append(cell)
    })
    root.append(grid)
    document.body.append(root)
    return Promise.all([...root.querySelectorAll('img')].map(image => image.decode()))
  }, { sources, labels, title: values.title })
  const shot = await worker.page.screenshot({ type: 'jpeg', quality: 92, fullPage: false })
  await writeFile(resolve(values.out), shot)
  await browser.close()
  console.log('Wrote ' + resolve(values.out))
}

const modes: Record<string, () => Promise<void>> = { video, stills, sheet }
if (!mode || !modes[mode]) {
  console.error('Use: record-film.ts video | stills | sheet')
  process.exit(2)
}
await modes[mode]()
