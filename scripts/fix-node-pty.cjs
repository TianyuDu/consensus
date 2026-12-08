// node-pty 1.1 ships its macOS spawn-helper without the execute bit, which makes
// every pty.spawn fail with "posix_spawnp failed". Restore it after install.
const fs = require('node:fs')
const path = require('node:path')
const root = path.join(__dirname, '..', 'node_modules', 'node-pty', 'prebuilds')
if (fs.existsSync(root)) {
  for (const dir of fs.readdirSync(root)) {
    const helper = path.join(root, dir, 'spawn-helper')
    if (fs.existsSync(helper)) fs.chmodSync(helper, 0o755)
  }
}
