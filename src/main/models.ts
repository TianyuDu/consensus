import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AgentId, ModelOption } from '../shared/types'

/**
 * The models and effort levels each CLI offers, for the composer's menus.
 * Codex and Kimi list them in their own local files; Claude Code documents
 * aliases for its latest models. Anything else can still be typed in.
 */

export interface ModelCatalog {
  models: ModelOption[]
  /** Effort levels for when no specific model is chosen. */
  efforts: string[]
}

const CLAUDE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max']

function readText(file: string): string | null {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

/** Value of a top-level `key = "value"` line in a TOML file (before the first [section]). */
function topLevelString(toml: string, key: string): string | null {
  for (const line of toml.split('\n')) {
    if (/^\s*\[/.test(line)) break
    const m = line.match(new RegExp(`^\\s*${key}\\s*=\\s*"([^"]*)"`))
    if (m) return m[1]
  }
  return null
}

function claudeCatalog(): ModelCatalog {
  // `claude --help`: "Use an alias for the latest model (e.g. 'fable', 'opus', or 'sonnet')".
  const models: ModelOption[] = [
    { id: 'fable', label: 'Fable', efforts: CLAUDE_EFFORTS },
    { id: 'opus', label: 'Opus', efforts: CLAUDE_EFFORTS },
    { id: 'sonnet', label: 'Sonnet', efforts: CLAUDE_EFFORTS }
  ]
  return { models, efforts: CLAUDE_EFFORTS }
}

/** ~/.codex/models_cache.json: the models Codex offers this account, with their reasoning levels. */
function codexCatalog(env: NodeJS.ProcessEnv): ModelCatalog {
  const home = env.CODEX_HOME || path.join(os.homedir(), '.codex')
  const configured = topLevelString(readText(path.join(home, 'config.toml')) ?? '', 'model')
  const models: ModelOption[] = []
  try {
    const cache = JSON.parse(readText(path.join(home, 'models_cache.json')) ?? '{}')
    const list: any[] = Array.isArray(cache?.models) ? cache.models : []
    for (const m of list) {
      if (!m?.slug || m.visibility === 'hide') continue
      const efforts = (Array.isArray(m.supported_reasoning_levels) ? m.supported_reasoning_levels : [])
        .map((e: any) => (typeof e === 'string' ? e : e?.effort ?? e?.level))
        .filter((e: unknown): e is string => typeof e === 'string' && /^[a-z]+$/.test(e))
      models.push({ id: String(m.slug), label: String(m.display_name || m.slug), efforts, isDefault: m.slug === configured })
    }
  } catch {
    // no cache yet: the composer still accepts a typed model
  }
  const fallback = models.find((m) => m.isDefault)?.efforts ?? ['low', 'medium', 'high']
  return { models, efforts: fallback }
}

/** ~/.kimi-code/config.toml: [models."<alias>"] sections with display_name and support_efforts. */
function kimiCatalog(env: NodeJS.ProcessEnv): ModelCatalog {
  const home = env.KIMI_CODE_HOME || path.join(os.homedir(), '.kimi-code')
  const toml = readText(path.join(home, 'config.toml')) ?? ''
  const defaultModel = topLevelString(toml, 'default_model')
  const models: ModelOption[] = []
  let current: ModelOption | null = null
  for (const line of toml.split('\n')) {
    const section = line.match(/^\s*\[(.+)\]\s*$/)
    if (section) {
      const m = section[1].match(/^models\."([^"]+)"$/)
      current = m ? { id: m[1], label: m[1].replace(/^.*\//, ''), efforts: [], isDefault: m[1] === defaultModel } : null
      if (current) models.push(current)
      continue
    }
    if (!current) continue
    const name = line.match(/^\s*display_name\s*=\s*"([^"]*)"/)
    if (name) current.label = name[1]
    const efforts = line.match(/^\s*support_efforts\s*=\s*\[(.*)\]/)
    if (efforts) current.efforts = [...efforts[1].matchAll(/"([a-z]+)"/g)].map((e) => e[1])
  }
  const fallback = models.find((m) => m.isDefault)?.efforts ?? ['low', 'high', 'max']
  return { models, efforts: fallback.length ? fallback : ['low', 'high', 'max'] }
}

export function modelCatalog(agent: AgentId, env: NodeJS.ProcessEnv): ModelCatalog {
  switch (agent) {
    case 'claude':
      return claudeCatalog()
    case 'codex':
      return codexCatalog(env)
    case 'kimi':
      return kimiCatalog(env)
    default:
      return { models: [], efforts: [] }
  }
}

const AGY_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']

/**
 * Group agy's flat list ("gemini-4-carbon-high<tab>Gemini 4 Carbon (High)") into
 * models with their efforts, since agy takes them separately:
 * `--model gemini-4-carbon --effort high`. Entries without an effort stay as they are.
 */
export function parseAgyModels(stdout: string): ModelCatalog {
  const models: ModelOption[] = []
  for (const line of stdout.split('\n')) {
    const [id, label] = line.split('\t').map((part) => part.trim())
    if (!id || !label || !validModel(id)) continue
    const m = id.match(/^(.+)-([a-z]+)$/)
    const effort = m && AGY_EFFORTS.includes(m[2]) ? m[2] : null
    const base = effort ? m![1] : id
    let model = models.find((x) => x.id === base)
    if (!model) models.push((model = { id: base, label: effort ? label.replace(/\s*\([^)]*\)\s*$/, '') : label, efforts: [] }))
    if (effort && !model.efforts.includes(effort)) model.efforts.push(effort)
  }
  for (const model of models) model.efforts.sort((a, b) => AGY_EFFORTS.indexOf(a) - AGY_EFFORTS.indexOf(b))
  // With agy's own default model, offer the efforts every Gemini model has.
  return { models, efforts: ['low', 'medium', 'high'] }
}

/** Antigravity CLI keeps no local model list, so ask it: `agy models` prints what this account can use. */
export function agyCatalog(bin: string, env: NodeJS.ProcessEnv): Promise<ModelCatalog> {
  return new Promise((resolve) => {
    execFile(bin, ['models'], { env, timeout: 15_000, maxBuffer: 1024 * 1024 }, (_err, stdout) => {
      const catalog = parseAgyModels(String(stdout ?? ''))
      resolve(catalog.models.length ? catalog : { models: [], efforts: [] })
    })
  })
}

/** A model name the CLIs can take as a single argument (and never mistake for a flag). */
export function validModel(model: string): boolean {
  return model === '' || (/^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,199}$/.test(model))
}

/** An effort level: a short lowercase word ('' = the CLI's default). */
export function validEffort(effort: string): boolean {
  return effort === '' || /^[a-z]{2,12}$/.test(effort)
}
