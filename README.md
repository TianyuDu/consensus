# Consensus

A Mac app that asks a **panel of AI agents** the same question and has an **administrator** collect their answers.

Any single model has blind spots: ask it for the key factors in choosing a PhD program and it may give you 7 of the 10 that matter, in its own order. Consensus sends one question to Claude Code, Codex, Gemini and Kimi side by side (each in its own live pane, Orca-style), then hands every answer, anonymised as *Panelist A, B, C…*, to an administrator agent. The administrator returns:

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
| Claude Code | `claude` | verified (streaming, web search, structured output) |
| Codex | `codex` | verified (answers, structured output). Research mode: see below |
| Gemini | `gemini` | beta, unverified. Google ended personal-account sign-in to Gemini CLI in June 2026, so it needs an API key or work licence |
| Kimi Code | `kimi` | verified (answers, web search; administrator parsed best-effort). Install with `npm install -g @moonshot-ai/kimi-code`, then sign in with `kimi login` |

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

The build is ad-hoc signed, so it runs on your own Mac. Distributing it to others needs a Developer ID certificate and notarisation (`mac.identity` in `electron-builder.yml`).

## How a panel runs

1. **Fan out.** Every selected agent gets the question at the same time, in its own empty scratch folder (never your files).
   - *Knowledge mode* (default): every tool is off, so agents answer from what they know. Fast, usually 10 to 30 s.
   - *Research mode*: agents may search the web and cite sources. Slower.
   - Agents are asked to give a numbered list, most important first, when the question calls for one. That is what puts ranks in the matrix (you can turn this off in Settings).
2. **Collect.** When every agent has finished (or you click **Summarize now**), the administrator receives the answers under random labels, so it can't favour a model by name. Claude Code and Codex are held to a JSON schema; other CLIs are parsed best-effort.
3. **Review.** The app maps the labels back to model names. You can run the administrator again with a different model from the same answers.

Runs are saved as JSON in `~/Library/Application Support/Consensus/runs/` (File → Show Runs Folder).

## Safety

- Agents run in a fresh empty temp folder, deleted after the run. Kimi is the exception: it records every folder it runs in as a project, so it always runs in one empty folder, `~/Library/Application Support/Consensus/workspaces/kimi`. Your Kimi session list then gets one project for all panels, not a new one per question.
- Claude Code: `--tools ""` (knowledge) or only `WebSearch,WebFetch` (research). Anything else that would need permission is denied.
- Codex: `--sandbox read-only`, with sub-agents, browser, apps and computer use disabled.
- Kimi: its print mode takes no permission flag, so each run gets a custom agent file (`--agent-file`) whose `tools` allowlist is empty (knowledge) or only `WebSearch, FetchURL` (research). Kimi rejects any tool call that isn't on the list, MCP tools included. It has no shell, no file writes and no sub-agents.

## Known limitations

- **Codex research mode** uses `web_search="cached"`, because some managed (enterprise) policies block live search. On a machine where Codex's code-mode host isn't installed, its web searches time out and Codex answers from knowledge instead. To try live search where your policy allows it, add `-c web_search="live"` under Codex → Extra arguments in Settings.
- Panels use your subscriptions' usage limits. Research mode uses more.
- Every model, the administrator included, can make mistakes. Hover a matrix cell, or turn on *Show notes*, to see what each model actually said.

## Project layout

```
src/main/          Electron main process
  agents.ts        one driver per CLI: flags + output parser
  orchestrator.ts  fan-out, timeouts, stop, administrator
  prompts.ts       panelist prompt, administrator prompt + JSON schema
  env.ts           login-shell PATH, strips nested Claude Code session vars
  store.ts         runs + settings on disk
src/preload/       typed IPC bridge
src/renderer/      React UI (composer, agent panes, administrator, matrix)
build/             icon (icon.svg → `npm run icon` → icon.png, icon.icns)
```
