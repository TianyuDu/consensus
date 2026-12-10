import { useEffect, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { ArrowUp, Brain, ChevronDown, ClipboardList, FolderOpen, Globe, Layers, LoaderCircle, Plus, SquareTerminal, TriangleAlert, X } from 'lucide-react'
import type { AgentId, AgentInfo, SeatSpec, Settings, StartRunInput } from '../../../shared/types'
import { AGENT_META, api, errorMessage } from '../lib'
import { Logo } from './Logo'
import { SeatMenu, modelLabel } from './SeatMenu'

// The first asks for a ranking and for numbers, so its report has both the matrix and the estimates.
// Then one that asks for a ranking only, and two that ask for numbers only.
const SUGGESTIONS = [
  'What matters most when opening a bubble tea shop near a US university campus, and what startup cost, monthly revenue and months to break even should I expect?',
  'Rank Python, Rust, Go and TypeScript as a first language for a new backend team.',
  'On a scale of 1 to 10, how risky is it to deploy to production on a Friday afternoon?',
  'How many hours of study does it take an English speaker to hold a basic conversation in Spanish, Mandarin and Japanese?'
]

/** The panel you set up last time (seats and administrator), remembered on this Mac. */
const STORE_KEY = 'consensus.composer.v1'

interface Saved {
  seats: SeatSpec[]
  admin: SeatSpec
  /** The folder the agents run in ('' = none). */
  folder?: string
}

function loadSaved(): Partial<Saved> {
  try {
    const value = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null')
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

interface Props {
  agents: AgentInfo[]
  settings: Settings
  draft: string
  onStart(input: StartRunInput): Promise<void>
  onSettingsChange(next: Settings): void
}

export function Composer({ agents, settings, draft, onStart, onSettingsChange }: Props) {
  const mode = settings.runMode
  // In terminal mode only CLIs with an interactive integration can join the panel.
  const usable = (a: AgentInfo | undefined) => !!a && a.installed && (mode !== 'terminal' || a.terminal)
  const agentInfo = (id: AgentId) => agents.find((a) => a.id === id)
  const installed = (id: AgentId) => !!agentInfo(id)?.installed

  const [question, setQuestion] = useState(draft)
  const [seats, setSeats] = useState<SeatSpec[]>(() => {
    const saved = (loadSaved().seats ?? []).filter((s) => s && installed(s.agent))
    if (saved.length > 0) return saved.map((s) => ({ agent: s.agent, model: s.model ?? '', effort: s.effort ?? '' }))
    return agents.filter((a) => a.installed && settings.agents[a.id].enabled).map((a) => ({ agent: a.id, model: '', effort: '' }))
  })
  const [admin, setAdmin] = useState<SeatSpec>(() => {
    const saved = loadSaved().admin
    if (saved && installed(saved.agent)) return { agent: saved.agent, model: saved.model ?? '', effort: saved.effort ?? '' }
    const id = installed(settings.adminAgent) ? settings.adminAgent : (agents.find((a) => a.installed)?.id ?? 'claude')
    return { agent: id, model: '', effort: '' }
  })
  // Kept with the settings, like the run mode, so the choice comes back with the next panel.
  const research = settings.research
  const [folder, setFolder] = useState<string>(() => {
    const saved = loadSaved().folder
    return typeof saved === 'string' ? saved : ''
  })
  const [openMenu, setOpenMenu] = useState<number | 'admin' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    localStorage.setItem(STORE_KEY, JSON.stringify({ seats, admin, folder } satisfies Saved))
  }, [seats, admin, folder])

  const activeSeats = seats.filter((s) => usable(agentInfo(s.agent)))
  const adminOk = usable(agentInfo(admin.agent))
  const canSend = question.trim().length > 0 && activeSeats.length > 0 && adminOk && !busy
  const anyUsable = agents.some(usable)

  const updateSeat = (index: number, next: SeatSpec) => setSeats((cur) => cur.map((s, i) => (i === index ? next : s)))
  const removeSeat = (index: number) => {
    setSeats((cur) => cur.filter((_, i) => i !== index))
    setOpenMenu(null)
  }
  const addSeat = (agent: AgentId, after?: number) =>
    setSeats((cur) => {
      const next = [...cur]
      const seat = { agent, model: '', effort: '' }
      if (after === undefined) next.push(seat)
      else next.splice(after + 1, 0, seat)
      return next
    })

  const submit = async () => {
    if (!canSend) return
    setBusy(true)
    setError(null)
    try {
      await onStart({ question: question.trim(), seats: activeSeats, research, admin, mode, folder: folder || undefined })
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  const chooseFolder = async () => {
    try {
      const chosen = await api.chooseFolder(folder || undefined)
      if (chosen) setFolder(chosen)
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  const folderName = folder.split('/').filter(Boolean).pop() ?? folder

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void submit()
    }
  }

  const detailOf = (seat: SeatSpec) => [modelLabel(agentInfo(seat.agent), seat.model), seat.effort].filter(Boolean).join(' · ')
  const unavailableReason = (a: AgentInfo | undefined, id: AgentId) =>
    !a?.installed
      ? `${a?.name ?? id} isn't installed (no "${a?.bin ?? id}" command found)`
      : `${a.name} can't run in a terminal yet. Switch to Background to include it.`
  const adminInfo = agentInfo(admin.agent)
  const adminDetail = detailOf(admin)
  const kimiInBackground = mode === 'headless' && activeSeats.some((s) => s.agent === 'kimi')

  return (
    <div className="composer-page">
      <div className="composer">
        <div className="hero">
          <Logo size={56} />
          <h1>Ask the panel</h1>
          <p>
            One question goes to every agent you pick. When they&rsquo;re done, the administrator collects their answers
            into one summary and a table showing which factors each model raised and how it ranked them.
          </p>
        </div>

        <div className="composer-card">
          <textarea
            autoFocus
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Ask anything… e.g. What matters most when opening a bubble tea shop?"
            spellCheck
          />

          <div className="composer-row panel-row">
            <span className="row-label">Panel</span>
            <div className="agent-chips">
              {seats.map((seat, i) => {
                const info = agentInfo(seat.agent)
                const ok = usable(info)
                const detail = detailOf(seat)
                return (
                  <div key={i} className="seat-wrap">
                    <button
                      className={`agent-chip on seat-chip ${ok ? '' : 'unavailable'}`}
                      style={{ '--agent': AGENT_META[seat.agent].color } as CSSProperties}
                      title={
                        ok
                          ? `Choose the model and effort for this seat${info?.note ? `\n${info.note}` : ''}`
                          : unavailableReason(info, seat.agent)
                      }
                      onClick={() => setOpenMenu(openMenu === i ? null : i)}
                    >
                      <span className="agent-dot" />
                      {info?.name ?? seat.agent}
                      {info && !info.verified && ok && <span className="beta">beta</span>}
                      {detail && <span className="seat-detail">{detail}</span>}
                      <ChevronDown size={12} className="caret" />
                    </button>
                    <button className="seat-remove" title="Remove from the panel" onClick={() => removeSeat(i)}>
                      <X size={10} strokeWidth={3} />
                    </button>
                    {openMenu === i && info && (
                      <SeatMenu
                        agents={agents}
                        value={seat}
                        onChange={(next) => updateSeat(i, next)}
                        onClose={() => setOpenMenu(null)}
                        defaultModel={(id) => settings.agents[id].model}
                        footer={
                          <>
                            <button
                              className="btn small"
                              onClick={() => {
                                addSeat(seat.agent, i)
                                setOpenMenu(i + 1)
                              }}
                            >
                              <Plus size={12} /> Add another {info.name}
                            </button>
                            <span className="spacer" />
                            <button className="btn small ghost" onClick={() => removeSeat(i)}>
                              Remove
                            </button>
                          </>
                        }
                      />
                    )}
                  </div>
                )
              })}
              {agents
                .filter((a) => !seats.some((s) => s.agent === a.id))
                .map((a) => (
                  <button
                    key={a.id}
                    className="agent-chip"
                    style={{ '--agent': AGENT_META[a.id].color } as CSSProperties}
                    disabled={!usable(a)}
                    title={usable(a) ? `Add ${a.name} ${a.version ?? ''}${a.note ? `\n${a.note}` : ''}` : unavailableReason(a, a.id)}
                    onClick={() => addSeat(a.id)}
                  >
                    <span className="agent-dot" />
                    {a.name}
                    {!a.verified && usable(a) && <span className="beta">beta</span>}
                  </button>
                ))}
            </div>
          </div>

          <div className="composer-row">
            <span className="row-label">Options</span>
            <button
              className={`toggle-chip ${mode === 'terminal' ? 'on' : ''}`}
              onClick={() => onSettingsChange({ ...settings, runMode: mode === 'terminal' ? 'headless' : 'terminal' })}
              title={
                mode === 'terminal'
                  ? 'Terminals: each agent runs interactively in its own terminal in this window, the way you would use it yourself. You can watch it, answer its prompts and keep chatting. Click to run agents in the background instead.'
                  : 'Background: each agent runs in its non-interactive print mode, fully automatic. Click to run agents in terminals instead.'
              }
            >
              {mode === 'terminal' ? <SquareTerminal size={14} /> : <Layers size={14} />}
              {mode === 'terminal' ? 'Terminals' : 'Background'}
            </button>
            <button
              className={`toggle-chip ${research ? 'on' : ''}`}
              onClick={() => onSettingsChange({ ...settings, research: !research })}
              title={
                research
                  ? 'Research mode: agents may search the web and cite sources (slower)'
                  : 'Knowledge mode: agents answer from what they already know, without tools (fast)'
              }
            >
              {research ? <Globe size={14} /> : <Brain size={14} />}
              {research ? 'Web search on' : 'Web search off'}
            </button>
            <div className="seat-wrap">
              <button
                className={`toggle-chip folder-chip ${folder ? 'on' : ''}`}
                onClick={() => void chooseFolder()}
                title={
                  folder
                    ? `The agents run in ${folder} and may read its files, without changing them. Each CLI may first ask you to trust the folder. Click to choose another folder.`
                    : 'No folder: each agent runs in an empty folder and sees none of your files. Click to choose a folder for the agents to run in and read.'
                }
              >
                <FolderOpen size={14} />
                <span className="folder-name">{folder ? folderName : 'No folder'}</span>
              </button>
              {folder && (
                <button className="seat-remove" title="Run the agents in empty folders again" onClick={() => setFolder('')}>
                  <X size={10} strokeWidth={3} />
                </button>
              )}
            </div>
            <div className="seat-wrap">
              <button
                className={`admin-chip ${adminOk ? '' : 'unavailable'}`}
                style={{ '--agent': AGENT_META[admin.agent].color } as CSSProperties}
                onClick={() => setOpenMenu(openMenu === 'admin' ? null : 'admin')}
                title={
                  adminOk
                    ? 'The administrator reads every answer without knowing which model wrote it, then writes the summary and the factor × model matrix. Click to choose who does it.'
                    : unavailableReason(adminInfo, admin.agent)
                }
              >
                <ClipboardList size={14} />
                <span className="admin-chip-label">Administrator:</span>
                <span className="agent-dot" />
                {adminInfo?.name ?? admin.agent}
                {adminDetail && <span className="seat-detail">{adminDetail}</span>}
                <ChevronDown size={12} className="caret" />
              </button>
              {openMenu === 'admin' && (
                <SeatMenu
                  agents={agents.filter(usable)}
                  value={admin}
                  onChange={setAdmin}
                  onClose={() => setOpenMenu(null)}
                  pickAgent
                  defaultModel={(id) => settings.agents[id].model}
                />
              )}
            </div>
            <span className="spacer" />
            <button className="send" disabled={!canSend} onClick={() => void submit()} title="Ask the panel (↩)">
              {busy ? <LoaderCircle size={16} className="spin" /> : <ArrowUp size={17} strokeWidth={2.5} />}
            </button>
          </div>
        </div>

        {kimiInBackground && (
          <div className="warning-box">
            <TriangleAlert size={14} /> Kimi Code&rsquo;s subscription is for interactive use only. To include Kimi, switch to
            Terminals.
          </div>
        )}
        {error && <div className="error-box">{error}</div>}
        {!anyUsable && agents.length > 0 && (
          <div className="error-box">
            No agent CLIs were found. Install Claude Code (`claude`) or Codex (`codex`), sign in once in a terminal, then
            reopen Posterior. If they are installed in an unusual place, set the path in Settings.
          </div>
        )}

        <div className="suggestions">
          <div className="suggestions-label">Try asking</div>
          {SUGGESTIONS.map((s) => (
            <button key={s} onClick={() => setQuestion(s)}>
              {s}
            </button>
          ))}
        </div>

        <p className="fineprint">
          Agents run on this Mac through your own CLI logins.{' '}
          {mode === 'terminal'
            ? 'Each opens in its own terminal, as if you had started it yourself: watch it, answer its prompts, keep chatting.'
            : 'Each runs in the background in an empty scratch folder with every tool off (research mode allows web search only).'}
        </p>
      </div>
    </div>
  )
}
