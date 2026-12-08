// Renders build/icon.svg into build/icon.png (1024px) and build/icon.icns.
// Run with: npx electron scripts/make-icon.cjs   (or: npm run icon)
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const buildDir = path.join(__dirname, '..', 'build')
const SIZES = [
  ['icon_16x16', 16],
  ['icon_16x16@2x', 32],
  ['icon_32x32', 32],
  ['icon_32x32@2x', 64],
  ['icon_128x128', 128],
  ['icon_128x128@2x', 256],
  ['icon_256x256', 256],
  ['icon_256x256@2x', 512],
  ['icon_512x512', 512],
  ['icon_512x512@2x', 1024]
]

app.dock?.hide()

app.whenReady().then(async () => {
  try {
    const svg = fs.readFileSync(path.join(buildDir, 'icon.svg'), 'utf8')
    const win = new BrowserWindow({
      width: 1024,
      height: 1024,
      show: false,
      frame: false,
      transparent: true,
      useContentSize: true,
      webPreferences: { offscreen: true }
    })
    win.webContents.setFrameRate(1)
    const html = `<!doctype html><html><body style="margin:0;background:transparent;overflow:hidden">${svg}</body></html>`
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    await new Promise((resolve) => setTimeout(resolve, 500))
    const image = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 })
    const full = image.resize({ width: 1024, height: 1024, quality: 'best' })
    fs.writeFileSync(path.join(buildDir, 'icon.png'), full.toPNG())

    const iconset = path.join(buildDir, 'icon.iconset')
    fs.rmSync(iconset, { recursive: true, force: true })
    fs.mkdirSync(iconset)
    for (const [name, size] of SIZES) {
      fs.writeFileSync(path.join(iconset, `${name}.png`), full.resize({ width: size, height: size, quality: 'best' }).toPNG())
    }
    execFileSync('iconutil', ['-c', 'icns', iconset, '-o', path.join(buildDir, 'icon.icns')])
    fs.rmSync(iconset, { recursive: true, force: true })
    console.log('Wrote build/icon.png and build/icon.icns')
  } catch (err) {
    console.error(err)
    process.exitCode = 1
  } finally {
    app.quit()
  }
})
