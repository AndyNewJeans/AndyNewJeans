// From this repository, run node scripts/capture.mjs [portfolio checkout] [preview URL].
// Reuse the portfolio's @playwright/test and Chromium. Capture the deployed UI by default.
import { writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const profile = resolve(import.meta.dirname, '..')
const checkout = process.argv[2] ?? resolve(profile, '../AndyNewJeans.github.io')
const site = process.argv[3] ?? 'https://andynewjeans.github.io'
const asset = name => resolve(profile, 'assets', name)
const { chromium } = createRequire(resolve(checkout, 'package.json'))('@playwright/test')
const browser = await chromium.launch({
  args: process.platform === 'darwin' ? ['--use-gl=angle', '--use-angle=metal'] : [],
})

async function capture(name, width, height, colorScheme, room = '') {
  const page = await browser.newPage({
    viewport: { width, height }, deviceScaleFactor: 2, colorScheme,
    reducedMotion: room ? 'reduce' : 'no-preference',
  })
  await page.goto(new URL('/?lang=en#' + room, site).href)
  const target = page.locator(room ? '.room.active .film-screen' : '.optical-basin-shell.is-home')
  await target.waitFor()
  await target.evaluate(async el => {
    await document.fonts.ready
    await Promise.all(Array.from(el.querySelectorAll('img'), image => image.decode()))
  })
  if (room) {
    const src = await page.locator('.room.active .tour-icon').evaluate(img => img.src)
    const icon = await page.request.get(src)
    if (!icon.ok() || !icon.headers()['content-type']?.includes('image/svg+xml')) {
      throw new Error('Missing project icon for ' + name)
    }
    await writeFile(asset(name + '.svg'), await icon.body())
  } else {
    await target.locator('[data-webgl-active="true"]').waitFor()
    await page.waitForTimeout(2600) // Give the first drops time to run down the glass.
  }

  // Preserve the component's own corners on both GitHub backgrounds.
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
  const clip = await target.evaluate(async el => {
    const { x, y, width, height, right, bottom } = el.getBoundingClientRect()
    const radius = getComputedStyle(el).borderRadius
    const root = document.getElementById('root')
    for (const surface of [document.documentElement, document.body, root]) surface.style.background = 'transparent'
    root.style.clipPath = `inset(${y}px ${innerWidth - right}px ${innerHeight - bottom}px ${x}px round ${radius})`
    await new Promise(ready => requestAnimationFrame(() => requestAnimationFrame(ready)))
    return { x, y, width, height, scale: devicePixelRatio }
  })
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'webp', quality: room ? 90 : 82, clip })
  await writeFile(asset(name + '.webp'), Buffer.from(data, 'base64'))
  console.log('Captured', name)
  await page.close()
}

try {
  for (const theme of ['light', 'dark']) {
    await capture('window-' + theme, 1068, 646, theme)
    await capture('window-mobile-' + theme, 456, 582, theme)
  }
  for (const [room, name] of Object.entries({ agents: 'footnote', operations: 'daybook', plotline: 'plotline' })) {
    await capture(name, 552, 782, 'light', room)
  }
} finally {
  await browser.close()
}
