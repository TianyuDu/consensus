# Consensus

A Mac app that asks a **panel of AI agents** the same question and has an **administrator** collect their answers.

Any single model has blind spots: ask it for the key factors in choosing a PhD program and it may give you 7 of the 10 that matter, in its own order. Consensus sends one question to Claude Code, Codex, Gemini and Kimi side by side (each in its own live terminal, Orca-style), then hands every answer, anonymised as *Panelist A, B, C…*, to an administrator agent. The administrator returns:

- a **summary** that leads with what the models agree on, then what only some raised, then where they disagree;
- a **factor × model matrix**: one row per factor, one column per model, each cell showing the rank that model gave it, or a red **—** when the model missed it;
- **disagreements**, points **only one model raised**, and points **every model missed** (kept separate, so the matrix stays faithful to the panel).

The agents are the official command-line tools running on your Mac with your own logins. There are no API keys and no server.

![Agents answering side by side](docs/panel.png)

![The administrator's factor × model matrix](docs/matrix.png)

## Requirements

- macOS (Apple Silicon or Intel), Node.js 20+
- At least one agent CLI, installed and signed in once in a terminal:

| Agent | Command | Status |
|---|---|---|
| Claude Code | `claude` | verified in terminals and in the background (web search, structured output) |
| Codex | `codex` | verified in terminals and in the background. Research mode: see below |
| Kimi Code | `kimi` | verified in terminals (its subscription is for interactive use). Install with `npm install -g @moonshot-ai/kimi-code`, then sign in with `kimi login` |
| Gemini | `gemini` | beta, background mode only, unverified. Google ended personal-account sign-in to Gemini CLI in June 2026, so it needs an API key or work licence |

## Download

An early alpha for Apple Silicon Macs is on the [Releases](https://github.com/TianyuDu/consensus/releases) page. Open the `.dmg` and drag Consensus to Applications.

The app isn't notarised by Apple yet, so macOS blocks it the first time. Try to open it once, then go to **System Settings → Privacy & Security** and click **Open Anyway**. If macOS instead says the app is damaged, run `xattr -dr com.apple.quarantine /Applications/Consensus.app` in Terminal.

On an Intel Mac, build it from source (below).

## Run it

```bash
npm install
npm run dev          # development, with hot reload
```

Build the app:

```bash
npm run package      # → dist/mac-arm64/Consensus.app  (drag it to /Applications)
npm run dist         # → dist/Consensus-<version>-arm64.dmg
```

The build is ad-hoc signed, so other Macs block its first launch (see Download). A Developer ID certificate and notarisation (`mac.identity` in `electron-builder.yml`) would remove that step.

## Setting up a panel

Everything is on the main panel:

- **Panel.** Click an agent to give it a seat. Click a seat to choose its **model** and **effort**, or **Add another** of the same CLI. One panel can compare, say, Claude Opus at high effort, Claude Sonnet at low effort and Kimi K3. The model lists come from each CLI: Claude Code's aliases, the models in Codex's cache and Kimi's config. Any other model id can be typed in.
- **Terminals / Background.** How the agents run (see below). Terminals is the default.
- **Knowledge / Research.** Answer from what the models know, or let them search the web and cite sources.
- **Administrator.** Which agent, model and effort writes the summary and the matrix.

| CLI | Model flag | Effort |
|---|---|---|
| Claude Code | `--model` | `--effort` (low, medium, high, xhigh, max) |
| Codex | `-m` | `-c model_reasoning_effort=…` (per model, e.g. up to `ultra`) |
| Kimi Code | `-m` | `KIMI_MODEL_THINKING_EFFORT` (low, high, max) |

## How a panel runs

1. **Fan out.** Every seat gets the question at the same time.
   - **Terminals** (default): each CLI runs in its normal interactive interface, in a real terminal in the window, as if you had started it yourself. Claude Code and Codex get the question as their first message; for Kimi it is typed into its input box. You can watch each one, answer its prompts and keep chatting. When an agent finishes its reply, the app reads that reply from the CLI's own session file on your Mac.
   - **Background**: each CLI runs in its non-interactive print mode (`claude -p`, `codex exec`, `kimi -p`), fully automatic, with its output streamed into the pane.
   - Agents are asked for a numbered list, most important first, when the question calls for one. That is what puts ranks in the matrix (you can turn this off in Settings).
2. **Collect.** When every agent has answered (or you click **Summarize now**), the administrator receives the answers under random labels, so it can't favour a model by name. In terminal mode it works in its own terminal too. In the background, Claude Code and Codex are held to a JSON schema; everything else is parsed best-effort.
3. **Review.** The app maps the labels back to model names. You can run the administrator again with another agent. In terminal mode, if you kept talking to a panelist, running the administrator again picks up that panelist's latest reply.

Terminals stay open after a panel, so you can follow up with any agent. They close when you click **Close terminals**, start a new panel or quit. A closed conversation can be reopened from its pane (↺).

Runs are saved as JSON in `~/Library/Application Support/Consensus/runs/` (File → Show Runs Folder).

## Plan usage

Every panel uses your subscriptions' usage limits, in terminals and in the background alike. Anthropic: when signed in with a plan, `claude -p` and the Agent SDK "still draw from your subscription limits" ([help article](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)). The sidebar shows how much of each plan is used, from what the CLIs themselves report. Consensus never reads or sends your login tokens.

- **Claude Code:** the 5-hour and weekly limits Claude Code passes to its status line ([docs](https://code.claude.com/docs/en/statusline)). Claude sessions started by Consensus get a session-only status line (`--settings`) that saves them, then runs your own status line if you have one. Shows up after Claude's first answer in a Consensus terminal.
- **Codex:** the `rate_limits` Codex writes into its own session files (`~/.codex/sessions`) after each reply, wherever you use Codex.
- **Kimi Code:** Kimi's local server, used the way Kimi's protocol guide tells other apps to: `kimi web --port 0 --json`, then `GET /api/v1/oauth/usage`. Kimi makes the call with its own login.

Hover a bar for reset times and how fresh the numbers are.

## Terms of use

Consensus never sees or stores your logins: it runs each provider's unmodified CLI, which signs in through its own flow. What the providers say:

- **Claude Code:** signing in to the unmodified Claude Code binary with your own subscription is explicitly allowed, including where another app hosts it. Third-party apps may not offer Claude.ai login or handle Claude credentials themselves. Plan limits assume ordinary, individual use. ([Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance))
- **Codex:** `codex exec` is the official way to run Codex from scripts. It reuses your saved sign-in, though OpenAI recommends API keys for automation. ([Authentication](https://learn.chatgpt.com/docs/auth), [Non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode))
- **Kimi Code:** "Kimi Code subscriptions are for personal interactive use only", and non-interactive automation isn't allowed. Use Kimi in terminal mode; the composer warns if it is on a background panel. ([Community guidelines](https://www.kimi.com/code/docs/en/kimi-code/community-guidelines.html))

Distributing Consensus to others as a product raises further questions (for example, Anthropic's commercial terms for products that run Claude Code). Check them before you do.

## Safety

- Agents run in empty folders, never in your files.
  - **Terminals:** one persistent, empty workspace per agent, `~/Library/Application Support/Consensus/workspaces/<agent>`. The first time, Claude Code and Kimi ask whether you trust that folder. The pane shows **Asks you to trust its folder**; answer in its terminal. The app never answers these prompts for you.
  - **Background:** a fresh temp folder per run, deleted afterwards (Kimi uses its workspace folder, because it records every folder it runs in).
- **Claude Code:** `--tools=` (no tools) in knowledge mode, or only `WebSearch,WebFetch` in research mode.
- **Codex:** `--sandbox read-only`, with sub-agents, browser, apps and computer use disabled.
- **Kimi in terminals:** interactive Kimi (2.8) ignores agent profiles, so it starts with its usual tools. It runs in its "manual" permission mode, though: anything beyond reading asks for your approval in its terminal, and the prompt tells it not to use tools in knowledge mode.
- **Kimi in the background:** a custom agent file (`--agent-file`) whose `tools` allowlist is empty, or only `WebSearch, FetchURL` in research mode. Kimi rejects any tool call that isn't on the list.
- When a CLI waits for you (a trust or permission prompt), its pane shows a pulsing badge.

## Known limitations

- **Terminal mode reads each CLI's session files** (checked with Claude Code 2.1, Codex 0.172 and Kimi Code 2.8). These are internal formats, so a CLI update could break answer collection for that CLI. Background mode uses documented interfaces and is the fallback.
- **Codex research mode** uses `web_search="cached"`, because some managed (enterprise) policies block live search. On a machine where Codex's code-mode host isn't installed, its web searches time out and Codex answers from knowledge instead. To try live search where your policy allows it, add `-c web_search="live"` under Codex → Extra arguments in Settings.
- Panels use your subscriptions' usage limits. Research mode and high effort use more.
- Every model, the administrator included, can make mistakes. Hover a matrix cell, or turn on *Show notes*, to see what each model actually said.

## Project layout

```
src/main/          Electron main process
  agents.ts        one driver per CLI: interactive launch, print-mode flags + output parser
  terminals.ts     real terminals (node-pty) with a headless xterm mirror
  transcripts.ts   reads finished replies from each CLI's session files
  models.ts        model and effort lists from each CLI's local config
  orchestrator.ts  fan-out, seats, stop, administrator
  prompts.ts       panelist prompt, administrator prompt + JSON schema
  env.ts           login-shell PATH, strips nested Claude Code session vars
  store.ts         runs + settings on disk
src/preload/       typed IPC bridge
src/renderer/      React UI (composer with seats, terminals, administrator, matrix)
build/             icon (icon.svg → `npm run icon` → icon.png, icon.icns)
scripts/           icon renderer; node-pty install fix
ISSUES.md          one short issue per request
```

## License

MIT. See [LICENSE](LICENSE).
