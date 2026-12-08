import fs from 'node:fs'
import path from 'node:path'
import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  shell,
  type MenuItemConstructorOptions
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
import { DRIVERS } from './agents'
import { agentEnv, commandVersion, which } from './env'
import { Orchestrator } from './orchestrator'
import { settleInterrupted, Store } from './store'
import { modelCatalog, validEffort, validModel } from './models'
import { claudeQuota, claudeStatusLineSettings, codexQuota, kimiQuota } from './quota'
import { TerminalManager } from './terminals'

app.setName('Consensus')

const RUN_ID = /^[A-Za-z0-9_-]+$/

let mainWindow: BrowserWindow | null = null
let store: Store
let orchestrator: Orchestrator
let terminals: TerminalManager
let settings: Settings
let agentCache: AgentInfo[] | null = null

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
  return which(override || DRIVERS[id].bin, env)
}

async function detectAgents(refresh = false): Promise<AgentInfo[]> {
  if (agentCache && !refresh) return agentCache
  const env = await agentEnv()
  agentCache = await Promise.all(
    AGENT_IDS.map(async (id) => {
      const driver = DRIVERS[id]
      const file = await resolveBin(id)
      const catalog = modelCatalog(id, env)
      return {
        id,
        name: driver.name,
        vendor: driver.vendor,
        bin: driver.bin,
        path: file,
        version: file ? await commandVersion(file, env) : null,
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

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1000,
    minHeight: 640,
    show: false,
    title: 'Consensus',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 20 },
    vibrancy: 'sidebar',
    visualEffectState: 'followWindow',
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = null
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
      label: 'Consensus',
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

async function readQuotas(refresh: boolean): Promise<AgentQuota[]> {
  const agents = await detectAgents()
  const env = await agentEnv()
  const quotaDir = path.join(app.getPath('userData'), 'quota')
  const out: AgentQuota[] = []
  for (const agent of agents) {
    if (!agent.installed || !agent.path) continue
    if (agent.id === 'claude') out.push(claudeQuota(quotaDir))
    else if (agent.id === 'codex') out.push(codexQuota(env))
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

function loadRun(id: string): Run | null {
  const live = orchestrator.get(id)
  if (live) return live
  const stored = store.readRun(id)
  return stored ? settleInterrupted(stored) : null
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
  ipcMain.handle('quota:get', (_e, refresh?: boolean) => readQuotas(!!refresh))
  ipcMain.handle('run:start', (_e, input: StartRunInput) =>
    orchestrator.start({
      question: String(input?.question ?? ''),
      seats: Array.isArray(input?.seats) ? input.seats.map(assertSeat) : [],
      research: !!input?.research,
      admin: assertSeat(input?.admin),
      mode: input?.mode === 'headless' ? 'headless' : 'terminal'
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
    tempRoot: path.join(app.getPath('temp'), 'consensus-runs'),
    workspaceRoot: path.join(app.getPath('userData'), 'workspaces'),
    terminals,
    claudeSettings: () => claudeStatusLineSettings(path.join(app.getPath('userData'), 'quota')),
    settings: () => settings,
    resolveBin,
    emit: (run) => send('run:update', run),
    runsChanged: () => send('runs:changed')
  })

  app.setAboutPanelOptions({
    applicationName: 'Consensus',
    applicationVersion: app.getVersion(),
    credits: 'Ask a panel of AI agents. An administrator collects their answers.'
  })

  const devIcon = path.join(__dirname, '../../build/icon.png')
  if (!app.isPackaged && process.platform === 'darwin' && fs.existsSync(devIcon)) {
    app.dock?.setIcon(devIcon)
  }

  registerIpc()
  buildMenu()
  createWindow()
  void detectAgents()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => orchestrator?.stopAll())

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
