import fs from 'node:fs'
import path from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  screen,
  shell,
  type MenuItemConstructorOptions,
  type Rectangle
} from 'electron'
import {
  AGENT_IDS,
  type AgentId,
  type AgentInfo,
  type AgentQuota,
  type AgentSettings,
  type MenuAction,
  type Run,
  type RunMode,
  type SeatSpec,
  type Settings,
  type StartRunInput,
  runStatus
} from '../shared/types'
import { DRIVERS, driverFor } from './agents'
import { openDevWindow, type DevWindow } from './devWindow'
import { agentEnv, commandVersion, which } from './env'
import { Orchestrator } from './orchestrator'
import { formerDataFolder, settleInterrupted, Store } from './store'
import { modelCatalog, validEffort, validModel, agyCatalog } from './models'
import { claudeAccount, claudeQuota, claudeStatusLineSettings, codexAccount, codexQuota, kimiQuota, type AccountInfo } from './quota'
import { TerminalManager } from './terminals'
import { backfillUsage } from './transcripts'
import { isNewer, latestVersion, updateHint } from './updates'

app.setName('Posterior')

// An install from before the rename keeps its data folder (see formerDataFolder). A test copy
// names its own folder with --user-data-dir, and that is left alone.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  const former = formerDataFolder(app.getPath('appData'), app.getName())
  if (former) app.setPath('userData', former)
}

/**
 * `--hidden`: the window is never put on screen and the app stays out of the Dock. A copy started
 * to test the app runs this way, so it can't appear in front of someone working on the same Mac.
 * It is driven and looked at over the DevTools protocol.
 */
const startHidden = app.commandLine.hasSwitch('hidden')
if (startHidden) app.dock?.hide()

const RUN_ID = /^[A-Za-z0-9_-]+$/

let mainWindow: BrowserWindow | null = null
let store: Store
let orchestrator: Orchestrator
let terminals: TerminalManager
let settings: Settings
let agentCache: AgentInfo[] | null = null
/** Set under `electron-vite dev`: how the window was left, for the app's next restart. */
let devWindow: DevWindow | null = null
/** True after a restart that found the app in the background: the window waits out of sight. */
let quiet = false
/** Shows the window once it has painted and may be seen. */
let showWindow: (() => void) | null = null
let quitting = false

// ---------------------------------------------------------------------------
// settings

function defaultSettings(): Settings {
  const agents = {} as Record<AgentId, AgentSettings>
  for (const id of AGENT_IDS) {
    agents[id] = { enabled: id === 'claude' || id === 'codex', model: '', binPath: '', extraArgs: '' }
  }
  return { agents, adminAgent: 'claude', research: false, askForRanking: true, timeoutMinutes: 15, runMode: 'terminal' }
}

function sanitizeSettings(input: Partial<Settings> | null | undefined): Settings {
  const base = defaultSettings()
  if (!input || typeof input !== 'object') return base
  const agents = { ...base.agents }
  for (const id of AGENT_IDS) {
    const given = (input.agents?.[id] ?? {}) as Partial<AgentSettings>
    agents[id] = {
      enabled: typeof given.enabled === 'boolean' ? given.enabled : base.agents[id].enabled,
      model: typeof given.model === 'string' && validModel(given.model.trim()) ? given.model.trim() : '',
      binPath: typeof given.binPath === 'string' ? given.binPath.trim() : '',
      extraArgs: typeof given.extraArgs === 'string' ? given.extraArgs.trim() : ''
    }
  }
  const timeout = Number(input.timeoutMinutes)
  return {
    agents,
    adminAgent: AGENT_IDS.includes(input.adminAgent as AgentId) ? (input.adminAgent as AgentId) : base.adminAgent,
    research: typeof input.research === 'boolean' ? input.research : base.research,
    askForRanking: typeof input.askForRanking === 'boolean' ? input.askForRanking : base.askForRanking,
    timeoutMinutes: Number.isFinite(timeout) ? Math.min(120, Math.max(1, Math.round(timeout))) : base.timeoutMinutes,
    runMode: (['terminal', 'headless'] as RunMode[]).includes(input.runMode as RunMode) ? (input.runMode as RunMode) : base.runMode
  }
}

// ---------------------------------------------------------------------------
// agents

async function resolveBin(id: AgentId): Promise<string | null> {
  const env = await agentEnv()
  const override = settings.agents[id].binPath
  const { bin, fallbackBin } = DRIVERS[id]
  if (override) return which(override, env)
  return which(bin, env) ?? (fallbackBin ? which(fallbackBin, env) : null)
}

async function detectAgents(refresh = false): Promise<AgentInfo[]> {
  if (agentCache && !refresh) return agentCache
  const env = await agentEnv()
  agentCache = await Promise.all(
    AGENT_IDS.map(async (id) => {
      const file = await resolveBin(id)
      const driver = driverFor(id, file)
      // Gemini through agy has no local model list: agy reports it.
      const catalog =
        id === 'gemini' && file && path.basename(file) === 'agy' ? await agyCatalog(file, env) : modelCatalog(id, env)
      const [version, latest] = file ? await Promise.all([commandVersion(file, env), latestVersion(driver.bin)]) : [null, null]
      const newer = version && latest && isNewer(latest, version) ? latest : null
      return {
        id,
        name: driver.name,
        vendor: driver.vendor,
        bin: driver.bin,
        path: file,
        version,
        update: newer && file ? { version: newer, command: updateHint(driver.bin, file) } : null,
        installed: !!file,
        verified: driver.verified,
        note: driver.note,
        terminal: !!driver.interactive,
        models: catalog.models,
        efforts: catalog.efforts
      }
    })
  )
  return agentCache!
}

// ---------------------------------------------------------------------------
// window + menu

function send(channel: string, ...args: unknown[]): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, ...args)
}

/** A remembered place for the window, unless no screen shows it any more. */
function onScreen(bounds: Rectangle | undefined): Rectangle | undefined {
  if (!bounds) return undefined
  const area = screen.getDisplayMatching(bounds).workArea
  const across = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x)
  const down = Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y)
  return across >= 200 && down >= 100 ? bounds : undefined
}

/** Notes how the window is now, for the app that replaces this one when the dev server restarts it. */
function noteWindow(): void {
  if (!devWindow || quitting) return
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null
  devWindow.save({ active: app.isActive(), bounds: win?.getNormalBounds() })
}

/** The app's user has switched to it: a window that waited out of sight may show. */
function reveal(): void {
  if (!quiet) return
  quiet = false
  showWindow?.()
}

function createWindow(): void {
  // A restart by the dev server puts the window back where it was.
  const before = devWindow?.before
  if (devWindow) devWindow.before = null
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    ...onScreen(before?.bounds),
    minWidth: 1000,
    minHeight: 640,
    show: false,
    title: 'Posterior',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 20 },
    vibrancy: 'sidebar',
    // The window is glass (styles.css). 'active' keeps the desktop blurred behind it while another
    // app is in front; left to follow the window, macOS draws an inactive window's blur flat.
    visualEffectState: 'active',
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow = win

  let painted = false
  showWindow = () => {
    if (painted && !startHidden && !quiet && !win.isDestroyed()) win.show()
  }
  win.once('ready-to-show', () => {
    painted = true
    showWindow?.()
    noteWindow()
  })
  win.on('moved', noteWindow)
  win.on('resized', noteWindow)
  win.on('closed', () => {
    mainWindow = null
    noteWindow()
  })

  // Links in answers open in the default browser, never inside the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow?.webContents.getURL()) {
      event.preventDefault()
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

function buildMenu(): void {
  const menuAction = (action: MenuAction) => () => {
    if (!mainWindow) createWindow()
    send('menu', action)
  }
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'Posterior',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { label: 'Settings…', accelerator: 'Cmd+,', click: menuAction('settings') },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'File',
      submenu: [
        { label: 'New Panel', accelerator: 'Cmd+N', click: menuAction('new') },
        {
          label: 'Show Runs Folder',
          click: () => void shell.openPath(store.runsDir)
        },
        { type: 'separator' },
        { role: 'close' }
      ]
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    { role: 'windowMenu' }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// ---------------------------------------------------------------------------
// IPC

function assertRunId(id: unknown): string {
  if (typeof id !== 'string' || !RUN_ID.test(id)) throw new Error('Invalid run id')
  return id
}

function assertAgent(id: unknown): AgentId {
  if (!AGENT_IDS.includes(id as AgentId)) throw new Error('Unknown agent')
  return id as AgentId
}

/** A seat from the renderer: a known CLI, plus a model and effort that can't pass for flags. */
function assertSeat(value: unknown): SeatSpec {
  const v = (value ?? {}) as Partial<SeatSpec>
  const model = typeof v.model === 'string' ? v.model.trim() : ''
  const effort = typeof v.effort === 'string' ? v.effort.trim() : ''
  if (!validModel(model)) throw new Error(`"${model}" isn't a valid model name.`)
  if (!validEffort(effort)) throw new Error(`"${effort}" isn't a valid effort level.`)
  return { agent: assertAgent(v.agent), model, effort }
}

/** A seat id ("claude", "claude-2", ...) or "admin". */
/** The folder a panel runs in: an existing directory given by its absolute path, or none. */
function assertFolder(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string' || !path.isAbsolute(value)) throw new Error('Invalid folder.')
  let real: string
  try {
    real = fs.realpathSync(value)
    if (!fs.statSync(real).isDirectory()) throw new Error('not a folder')
  } catch {
    throw new Error(`The folder ${value} can't be opened. Choose another one, or clear it.`)
  }
  return real
}

function assertSeatKey(key: unknown): string {
  if (key === 'admin') return key
  if (typeof key === 'string' && /^[a-z]+(-\d{1,2})?$/.test(key) && AGENT_IDS.includes(key.replace(/-\d+$/, '') as AgentId)) {
    return key
  }
  throw new Error('Unknown seat')
}

// Kimi's usage is fetched live (it starts its local server for a moment), so keep it briefly.
let kimiCache: { at: number; value: AgentQuota } | null = null
let kimiPending: Promise<AgentQuota> | null = null

// Who is signed in changes rarely, and asking starts each CLI for a moment, so keep the answers longer.
const accountCache = new Map<AgentId, { at: number; value: AccountInfo }>()
const accountPending = new Map<AgentId, Promise<AccountInfo>>()

async function accountOf(id: 'claude' | 'codex', bin: string, env: NodeJS.ProcessEnv, refresh: boolean): Promise<AccountInfo> {
  const cached = accountCache.get(id)
  if (cached && !refresh && Date.now() - cached.at < 600_000) return cached.value
  let pending = accountPending.get(id)
  if (!pending) {
    pending = (id === 'claude' ? claudeAccount(bin, env) : codexAccount(bin, env)).finally(() => accountPending.delete(id))
    accountPending.set(id, pending)
  }
  const value = await pending
  accountCache.set(id, { at: Date.now(), value })
  return value
}

function withAccount(quota: AgentQuota, info: AccountInfo): AgentQuota {
  return {
    ...quota,
    account: info.account,
    plan: quota.plan ?? info.plan,
    note: [quota.note, info.note].filter(Boolean).join('\n') || null
  }
}

async function readQuotas(refresh: boolean): Promise<AgentQuota[]> {
  const agents = await detectAgents()
  const env = await agentEnv()
  const quotaDir = path.join(app.getPath('userData'), 'quota')
  const out: AgentQuota[] = []
  for (const agent of agents) {
    if (!agent.installed || !agent.path) continue
    if (agent.id === 'claude') out.push(withAccount(claudeQuota(quotaDir), await accountOf('claude', agent.path, env, refresh)))
    else if (agent.id === 'codex') out.push(withAccount(codexQuota(env), await accountOf('codex', agent.path, env, refresh)))
    else if (agent.id === 'kimi') {
      if (refresh || !kimiCache || Date.now() - kimiCache.at > 120_000) {
        kimiPending ??= kimiQuota(agent.path, path.join(app.getPath('userData'), 'workspaces', 'kimi'), env).finally(() => {
          kimiPending = null
        })
        kimiCache = { at: Date.now(), value: await kimiPending }
      }
      out.push(kimiCache.value)
    }
  }
  return out
}

async function loadRun(id: string): Promise<Run | null> {
  const env = await agentEnv()
  const live = orchestrator.get(id)
  if (live) return live
  const stored = store.readRun(id)
  if (!stored) return null
  // A run saved before the app collected tokens: read them once from the sessions it recorded.
  try {
    if (backfillUsage(stored, env)) store.writeRun(stored)
  } catch (err) {
    console.error('Could not read the tokens of a saved run', err)
  }
  return settleInterrupted(stored)
}

function registerIpc(): void {
  ipcMain.handle('agents:detect', (_e, refresh?: boolean) => detectAgents(!!refresh))
  ipcMain.handle('settings:get', () => settings)
  ipcMain.handle('settings:save', async (_e, next: Settings) => {
    settings = sanitizeSettings(next)
    store.writeSettings(settings)
    await detectAgents(true) // binary paths may have changed
    return settings
  })
  ipcMain.handle('runs:list', () => store.listRuns())
  ipcMain.handle('runs:get', (_e, id: unknown) => loadRun(assertRunId(id)))
  ipcMain.handle('runs:delete', (_e, id: unknown) => {
    const runId = assertRunId(id)
    const live = orchestrator.get(runId)
    if (live && runStatus(live) === 'running') throw new Error('Stop the run before deleting it.')
    orchestrator.discard(runId) // closes its terminals
    store.deleteRun(runId)
    send('runs:changed')
  })
  ipcMain.handle('runs:reveal', () => shell.openPath(store.runsDir).then(() => undefined))
  ipcMain.handle('folder:choose', async (_e, current?: unknown) => {
    const options = {
      title: 'Choose the folder the agents run in',
      buttonLabel: 'Choose',
      defaultPath: typeof current === 'string' && current ? current : undefined,
      properties: ['openDirectory' as const]
    }
    const result = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options)
    return result.canceled || !result.filePaths[0] ? null : result.filePaths[0]
  })
  ipcMain.handle('quota:get', (_e, refresh?: boolean) => readQuotas(!!refresh))
  ipcMain.handle('run:start', (_e, input: StartRunInput) =>
    orchestrator.start({
      question: String(input?.question ?? ''),
      seats: Array.isArray(input?.seats) ? input.seats.map(assertSeat) : [],
      research: !!input?.research,
      admin: assertSeat(input?.admin),
      mode: input?.mode === 'headless' ? 'headless' : 'terminal',
      folder: assertFolder(input?.folder)
    })
  )
  ipcMain.handle('run:stop', (_e, runId: unknown, key: unknown) =>
    orchestrator.stopAgent(assertRunId(runId), assertSeatKey(key))
  )
  ipcMain.handle('run:summarize', (_e, runId: unknown) => orchestrator.summarizeNow(assertRunId(runId)))
  ipcMain.handle('run:rerun-admin', (_e, runId: unknown, admin: unknown) =>
    orchestrator.rerunAdmin(assertRunId(runId), assertSeat(admin))
  )
  ipcMain.handle('run:end-sessions', (_e, runId: unknown) => orchestrator.endSessions(assertRunId(runId)))
  ipcMain.handle('run:reopen', (_e, runId: unknown, key: unknown) =>
    orchestrator.reopenSession(assertRunId(runId), assertSeatKey(key))
  )

  // Terminals (fire-and-forget; unknown ids are ignored).
  const termId = (id: unknown) => (typeof id === 'string' && id.length < 200 ? id : '')
  ipcMain.on('term:attach', (_e, id: unknown) => terminals.attach(termId(id)))
  ipcMain.on('term:detach', (_e, id: unknown) => terminals.detach(termId(id)))
  ipcMain.on('term:input', (_e, id: unknown, data: unknown) => {
    if (typeof data === 'string' && data.length <= 1_000_000) terminals.write(termId(id), data)
  })
  ipcMain.on('term:resize', (_e, id: unknown, cols: unknown, rows: unknown) => {
    const c = Math.floor(Number(cols))
    const r = Math.floor(Number(rows))
    if (Number.isFinite(c) && Number.isFinite(r) && c <= 1000 && r <= 500) terminals.resize(termId(id), c, r)
  })
}

// ---------------------------------------------------------------------------
// lifecycle

app.whenReady().then(() => {
  store = new Store(app.getPath('userData'))
  settings = sanitizeSettings(store.readSettings())
  terminals = new TerminalManager((id, data, reset) => send('term:data', id, data, reset))
  orchestrator = new Orchestrator({
    store,
    tempRoot: path.join(app.getPath('temp'), 'posterior-runs'),
    workspaceRoot: path.join(app.getPath('userData'), 'workspaces'),
    terminals,
    claudeSettings: () => claudeStatusLineSettings(path.join(app.getPath('userData'), 'quota')),
    settings: () => settings,
    resolveBin,
    emit: (run) => send('run:update', run),
    runsChanged: () => send('runs:changed')
  })

  app.setAboutPanelOptions({
    applicationName: 'Posterior',
    applicationVersion: app.getVersion(),
    credits: 'Ask a panel of AI agents. An administrator collects their answers.'
  })

  const devIcon = path.join(__dirname, '../../build/icon.png')
  if (!app.isPackaged && process.platform === 'darwin' && fs.existsSync(devIcon)) {
    app.dock?.setIcon(devIcon)
  }

  // Restarted by the dev server while its developer was in another app: the window comes back
  // out of sight, and shows when they switch to this app.
  devWindow = openDevWindow(app.getPath('temp'))
  quiet = !!devWindow?.before && !devWindow.before.active
  app.on('did-become-active', () => {
    reveal()
    noteWindow()
  })
  app.on('did-resign-active', noteWindow)

  registerIpc()
  buildMenu()
  createWindow()
  void detectAgents()

  app.on('activate', () => {
    reveal()
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  // The windows close next; the note keeps how they were before that.
  quitting = true
  orchestrator?.stopAll()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
