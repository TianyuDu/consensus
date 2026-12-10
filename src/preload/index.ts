import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { PosteriorApi, MenuAction, Run } from '../shared/types'

function subscribe<T extends unknown[]>(channel: string, cb: (...args: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, ...args: unknown[]) => cb(...(args as T))
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const api: PosteriorApi = {
  detectAgents: (refresh) => ipcRenderer.invoke('agents:detect', refresh),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  listRuns: () => ipcRenderer.invoke('runs:list'),
  getRun: (id) => ipcRenderer.invoke('runs:get', id),
  deleteRun: (id) => ipcRenderer.invoke('runs:delete', id),
  startRun: (input) => ipcRenderer.invoke('run:start', input),
  stopAgent: (runId, agentId) => ipcRenderer.invoke('run:stop', runId, agentId),
  summarizeNow: (runId) => ipcRenderer.invoke('run:summarize', runId),
  rerunAdmin: (runId, adminAgent) => ipcRenderer.invoke('run:rerun-admin', runId, adminAgent),
  revealRunsFolder: () => ipcRenderer.invoke('runs:reveal'),
  chooseFolder: (current) => ipcRenderer.invoke('folder:choose', current),
  getQuotas: (refresh) => ipcRenderer.invoke('quota:get', refresh),
  endSessions: (runId) => ipcRenderer.invoke('run:end-sessions', runId),
  reopenSession: (runId, key) => ipcRenderer.invoke('run:reopen', runId, key),
  terminalAttach: (id) => ipcRenderer.send('term:attach', id),
  terminalDetach: (id) => ipcRenderer.send('term:detach', id),
  terminalInput: (id, data) => ipcRenderer.send('term:input', id, data),
  terminalResize: (id, cols, rows) => ipcRenderer.send('term:resize', id, cols, rows),
  onTerminalData: (cb) => subscribe<[string, string, boolean]>('term:data', cb),
  onRunUpdate: (cb) => subscribe<[Run]>('run:update', cb),
  onRunsChanged: (cb) => subscribe<[]>('runs:changed', cb),
  onMenu: (cb) => subscribe<[MenuAction]>('menu', cb)
}

contextBridge.exposeInMainWorld('api', api)
