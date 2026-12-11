<div align="center">

<img src="build/icon.png" width="112" alt="The Posterior app icon">

# Posterior

### Ask every model. See what holds up.

A Mac app that asks a **panel of AI agents** the same question and has an **administrator** collect their answers.

[![Status: alpha](https://img.shields.io/badge/status-alpha-orange)](#download)
[![Platform: macOS](https://img.shields.io/badge/platform-macOS-lightgrey)](#requirements)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Website](https://tianyudu.github.io/posterior/) · [Download](#download) · [What to ask](#what-to-ask) · [Setting up a panel](#setting-up-a-panel) · [How a panel runs](#how-a-panel-runs) · [Safety](#safety) · [Terms of use](#terms-of-use)

</div>

![Five models from three agents answering one question side by side](docs/panel.png)

A single model gives you one opinion, with its own blind spots and its own sense of what matters most. Posterior asks several at once: your question goes to every agent on the panel (Claude Code, Codex, Gemini, Kimi), each answers on its own, and an administrator agent then compares the answers without knowing which model wrote which. Its report tells you:

- **how far the models agree**: a consensus score from 0 to 100, with a sentence on what they agree on and where they differ;
- **what they said**: a summary that leads with the common ground, then what only some raised, then the disagreements;
- **who said what**: a factor × model matrix, showing how each model ranked each point, or that it left it out;
- **how sure the numbers are**: for a question that asks for quantities, each model's range and most likely value, and the panel's pooled range;
- **what stands out**: points only one model raised, and points every model missed.

The name comes from statistics: a posterior is what you believe after seeing the evidence. Here the evidence is every model's answer.

The agents are the official command-line tools running on your Mac with your own logins. There are no API keys and no server.

## What it looks like

**The matrix.** One row per factor and one column per model. A cell holds the rank that model gave the factor, and a faint dash means the model didn't mention it. Rows are grouped by how many models raised the factor.

![The administrator's factor × model matrix](docs/matrix.png)

**Estimates.** For a question that asks for numbers, each bar is one model's 80% range, with a dot at its most likely value. The shaded band marks the values inside every model's range, and the Pooled row mixes the ranges.

![Each of five models' ranges for startup cost and franchise fees, with the pooled range](docs/estimates.png)

## What to ask

Posterior suits questions where a second and a third opinion are worth having. These are the examples under the question box:

| Example | Asks for | Shown as |
|---|---|---|
| What matters most when opening a bubble tea shop near a US university campus, and what startup cost, monthly revenue and months to break even should I expect? | a ranking and numbers | the matrix and estimates |
| Rank Python, Rust, Go and TypeScript as a first language for a new backend team. | a ranking | the matrix |
| On a scale of 1 to 10, how risky is it to deploy to production on a Friday afternoon? | a number | estimates |
| How many hours of study does it take an English speaker to hold a basic conversation in Spanish, Mandarin and Japanese? | numbers | estimates |

Turn **web search** on when the answer depends on recent facts, and choose a **folder** to ask about a project of your own (see [Setting up a panel](#setting-up-a-panel)).

## Requirements

A Mac with Apple Silicon (M1 or later), and an internet connection: the agents answer from their providers' servers. The download is for Apple Silicon only. An Intel Mac can build the app from source (see [Run it](#run-it)), which hasn't been tested.

| | Minimum | Recommended |
|---|---|---|
| macOS | 13 Ventura (13.5 for Kimi Code) | the latest; Posterior is tested on macOS 27 |
| Memory | 8 GB | 16 GB, for large panels alongside your other apps |
| Free space | 1 GB: the app and one agent | 3 GB: all four agents, with room for their updates |
| Screen | any Mac screen (the window needs 1000 × 640 points) | a large or second display, to watch more agents side by side |
| Agents | one, signed in | two or more, from different companies |

Where these figures come from, checked on 2026-12-10:

- **macOS.** Posterior is built on Electron 45, which runs on macOS 13 and later. The agents set their own floors: Claude Code needs macOS 13, Kimi Code 13.5, Antigravity CLI 12 and Codex 11. Posterior is tested on macOS 27; earlier versions aren't checked.
- **Memory**, as Activity Monitor counts it. The app uses 0.4 to 1 GB, most of it to draw the window, and each agent 0.1 to 0.4 GB, more as its conversation grows. A terminal panel of seven agents, from all four CLIs, used 1.3 GB in all, and no more than 2.2 GB at its peak.
- **Disk.** The app takes 261 MB (the download is 116 MB), and each agent about 200 to 300 MB. Claude Code keeps its last few versions, about 1 GB in all. A saved panel takes well under 1 MB.
- **Node.js** isn't needed to use the download. Building from source needs Node.js 22.12 or later, and the Gemini CLI needs Node.js 20 or later.

The agents, each installed and signed in once in a terminal:

| Agent | Command | Status |
|---|---|---|
| Claude Code | `claude` | verified in terminals and in the background (web search, structured output) |
| Codex | `codex` | verified in terminals and in the background. Research mode: see below |
| Kimi Code | `kimi` | verified in terminals (its subscription is for interactive use). Install with `npm install -g @moonshot-ai/kimi-code`, then sign in with `kimi login` |
| Gemini | `agy` (or `gemini`) | beta, not yet verified end to end. Runs through Antigravity CLI (`agy`, built for 1.5.27), in terminals and in the background. agy asks you to trust each new workspace folder, and in its terminal it keeps its usual tools, so it may search the web even with web search off. Without `agy`, the Gemini CLI (`gemini`) is used instead; Google ended personal-account sign-in to it in June 2026, so it needs an API key or work licence |

## Download

An early alpha for Apple Silicon Macs with macOS 13 or later is on the [Releases](https://github.com/TianyuDu/posterior/releases) page: `v0.1.0-alpha.3`, from 2026-12-11. Open the `.dmg` and drag Posterior to Applications.

The app isn't notarised by Apple yet, so macOS blocks it the first time. Try to open it once, then go to **System Settings → Privacy & Security** and click **Open Anyway**. If macOS instead says the app is damaged, run `xattr -dr com.apple.quarantine /Applications/Posterior.app` in Terminal.

If you used the first alpha, when the app was called Consensus: Posterior keeps using the data folder that version made, so your saved panels and settings carry over, and the old app can go to the Trash. [`changelog/0.1.0-alpha.2.md`](changelog/0.1.0-alpha.2.md) and [`changelog/0.1.0-alpha.3.md`](changelog/0.1.0-alpha.3.md) list what has changed since.

On an Intel Mac, build it from source (below).

## Run it

With Node.js 22.12 or later:

```bash
npm install
npm run dev          # development, with hot reload
```

Build the app:

```bash
npm run package      # → dist/mac-arm64/Posterior.app  (drag it to /Applications)
npm run dist         # → dist/Posterior-<version>-arm64.dmg
```

The build is ad-hoc signed, so other Macs block its first launch (see Download). A Developer ID certificate and notarisation (`mac.identity` in `electron-builder.yml`) would remove that step.

## Setting up a panel

Everything is on the main panel:

- **Panel.** Click an agent to give it a seat. Click a seat to choose its **model** and **effort**, or **Add another** of the same CLI. One panel can compare, say, Claude Opus at high effort, Claude Sonnet at low effort and Kimi K3. The model lists come from each CLI: Claude Code's aliases, the models in Codex's cache and Kimi's config. Any other model id can be typed in.
- **Terminals / Background.** How the agents run (see below). Terminals is the default.
- **Knowledge / Research.** Answer from what the models know, or let them search the web and cite sources.
- **Folder.** By default the agents see none of your files. Choose a folder to ask about a project: the panelists then run in that folder and may read its files, without changing them (see Safety). Click the × on the chip to go back to no folder.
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
   - When the question asks for numbers, agents give each as a low, a most likely and a high value, with its unit and assumptions. The low and high are meant as an 80% range: the true value should fall below the low about one time in ten, and above the high about one time in ten.
2. **Collect.** When every agent has answered (or you click **Summarize now**), the administrator receives the answers under random labels, so it can't favour a model by name. In terminal mode it works in its own terminal too. In the background, Claude Code and Codex are held to a JSON schema; everything else is parsed best-effort.
3. **Review.** The app maps the labels back to model names. You can run the administrator again with another agent. In terminal mode, if you kept talking to a panelist, running the administrator again picks up that panelist's latest reply.
   - **Consensus score.** The report opens with the administrator's rating of how far the answers agree, from 0 to 100. It rates on a fixed scale of five levels (no, weak, partial, broad and strong consensus) and compares what a reader would take away from each answer: the bottom line first, then the main points and their order, then any numbers. Beside the score, the app shows counts it takes from the matrix and the estimates itself, with no model call: how many factors every model raised, how many only one raised, how many models put the same factor first, and how many quantities have a value inside every model's range. Check the score against them. A report written before the score existed shows the counts and no score, until you run the administrator again.
   - **Estimates.** The administrator lines the numbers up by quantity and copies each model's values; it does not add its own. The app then pools them itself, with no extra model call: the pooled value and range are the median and the 10th to 90th percentile of an equal mix of the models' ranges (on a log scale when every value is positive). Quantities in the same unit share an axis, and *Show assumptions* shows what each number rests on.

Terminals stay open after a panel, so you can follow up with any agent. They close when you click **Close terminals**, start a new panel or quit. A closed conversation can be reopened from its pane (↺).

**Minimal view.** The eye button at the right of the toolbar (⇧⌘M) hides what sits at the right of each header: status words, timers, labels, switches and buttons. Point at a header to bring its details back. Agents that wait for you and failures stay visible.

Runs are saved as JSON in `~/Library/Application Support/Posterior/runs/` (File → Show Runs Folder). A Mac that ran the app under its former name, Consensus, keeps its data in the folder with that name.

## Plan usage

Every panel uses your subscriptions' usage limits, in terminals and in the background alike. Anthropic: when signed in with a plan, `claude -p` and the Agent SDK "still draw from your subscription limits" ([help article](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)). The sidebar shows how much of each plan is used, from what the CLIs themselves report. Posterior never reads or sends your login tokens.

- **Claude Code:** the 5-hour and weekly limits Claude Code passes to its status line ([docs](https://code.claude.com/docs/en/statusline)). Claude sessions started by Posterior get a session-only status line (`--settings`) that saves them, then runs your own status line if you have one. Shows up after Claude's first answer in a Posterior terminal.
- **Codex:** the `rate_limits` Codex writes into its own session files (`~/.codex/sessions`) after each reply, wherever you use Codex.
- **Kimi Code:** Kimi's local server, used the way Kimi's protocol guide tells other apps to: `kimi web --port 0 --json`, then `GET /api/v1/oauth/usage`. Kimi makes the call with its own login.

Hover a bar for reset times and how fresh the numbers are.

Under each agent's name the sidebar also shows the account it is signed in as, again as the CLI reports it: `claude auth status`, Codex's app server (`account/read`) and Kimi's local server (a nickname, because Kimi signs in by phone). `agy` doesn't report its account. If an API key is set in your shell, Claude Code may use it instead of your plan; the usage tooltip says so.

### Tokens and estimated cost

Under each agent's name, a pane shows the tokens its conversation has used and what they would cost: for example `20.4k tokens · ≈ $0.15`. The panel's header adds up its agents, the administrator shows its own, and hovering any of them gives the breakdown (input, cached, output, reasoning).

- **The tokens** are the ones each CLI records about its own session. They keep counting while you talk to an agent. In the background, Gemini reports none.
- **The cost is an estimate, not a charge.** A plan isn't billed per token, so the app prices the tokens at the list price of the same model on its provider's API (the table in `src/shared/usage.ts`, read on 9 December 2026). Claude Code works out this figure itself when a session closes, and the app then shows Claude Code's. A model with no list price shows its tokens only.

## Terms of use

Posterior never sees or stores your logins: it runs each provider's unmodified CLI, which signs in through its own flow. What the providers say:

- **Claude Code:** signing in to the unmodified Claude Code binary with your own subscription is explicitly allowed, including where another app hosts it. Third-party apps may not offer Claude.ai login or handle Claude credentials themselves. Plan limits assume ordinary, individual use. ([Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance))
- **Codex:** `codex exec` is the official way to run Codex from scripts. It reuses your saved sign-in, though OpenAI recommends API keys for automation. ([Authentication](https://learn.chatgpt.com/docs/auth), [Non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode))
- **Kimi Code:** "Kimi Code subscriptions are for personal interactive use only", and non-interactive automation isn't allowed. Use Kimi in terminal mode; the composer warns if it is on a background panel. ([Community guidelines](https://www.kimi.com/code/docs/en/kimi-code/community-guidelines.html))

Distributing Posterior to others as a product raises further questions (for example, Anthropic's commercial terms for products that run Claude Code). Check them before you do.

## Safety

- Agents run in empty folders, never in your files, unless you choose a folder for a panel.
  - **A folder you chose:** the panelists run there and are told to read only. The administrator stays in its own empty folder.
    - Claude Code gets only its `Read`, `Glob` and `Grep` tools.
    - Codex keeps `--sandbox read-only`; its command host stays on, because Codex reads files through commands.
    - Kimi and Gemini keep their usual tools and ask before anything beyond reading.
    - Each CLI may ask whether you trust the folder, and it loads that folder's own instruction files (`CLAUDE.md`, `AGENTS.md`).
    - In terminals, two seats of Codex, of Kimi or of Gemini start one after the other there, a few seconds apart. Their conversations look alike on disk (the same question, from the same folder), so the app tells them apart by the order they start in; the waiting pane says which seat it waits for.
  - **Terminals:** one persistent, empty workspace per agent, `~/Library/Application Support/Posterior/workspaces/<agent>`. The first time, Claude Code and Kimi ask whether you trust that folder. The pane shows **Asks you to trust its folder**; answer in its terminal. The app never answers these prompts for you.
  - **Background:** a fresh temp folder per run, deleted afterwards (Kimi uses its workspace folder, because it records every folder it runs in).
- **Claude Code:** `--tools=` (no tools) in knowledge mode, or only `WebSearch,WebFetch` in research mode.
- **Codex:** `--sandbox read-only`, with sub-agents, browser, apps and computer use disabled.
- **Kimi in terminals:** interactive Kimi (2.8) ignores agent profiles, so it starts with its usual tools. It runs in its "manual" permission mode, though: anything beyond reading asks for your approval in its terminal, and the prompt tells it not to use tools in knowledge mode.
- **Kimi in the background:** a custom agent file (`--agent-file`) whose `tools` allowlist is empty, or only `WebSearch, FetchURL` in research mode. Kimi rejects any tool call that isn't on the list.
- When a CLI waits for you (a trust or permission prompt), its pane shows a pulsing badge.

## Known limitations

- **Terminal mode reads each CLI's session files** (last checked on 2026-12-10, with Claude Code 2.1.340, Codex 0.174.0, Kimi Code 2.9.1 and Antigravity CLI 1.5.28). These are internal formats, so a CLI update could break answer collection for that CLI. Background mode uses documented interfaces and is the fallback.
- **Codex research mode** uses `web_search="cached"`, because some managed (enterprise) policies block live search. On a machine where Codex's code-mode host isn't installed, its web searches time out and Codex answers from knowledge instead. To try live search where your policy allows it, add `-c web_search="live"` under Codex → Extra arguments in Settings.
- Panels use your subscriptions' usage limits. Research mode and high effort use more.
- Every model, the administrator included, can make mistakes. Hover a matrix cell, or turn on *Show notes*, to see what each model actually said.
- The pooled range treats the models as independent experts, but they learned from overlapping data. Read the spread as how far the panel disagrees, not as the probability of each value.
- The consensus score is the administrator's judgement, and two administrators can read the same answers differently. On one panel of six answers, Codex found 19 factors, 7 of them raised by every model, and rated 90; Claude Code (`sonnet`) found 14 factors, 3 raised by every model, and rated 74. On three test panels the two were between 4 and 17 points apart. Compare scores only between reports from the same administrator, and check a score against the counts beside it. The score measures agreement, not accuracy, and models that learned from overlapping data can agree on a mistake.

## Status and feedback

Posterior is an early alpha.

- [`changelog/0.1.0-alpha.3.md`](changelog/0.1.0-alpha.3.md): what the current download changed since `v0.1.0-alpha.2`.
- [`changelog/0.1.0-alpha.2.md`](changelog/0.1.0-alpha.2.md): what `v0.1.0-alpha.2` changed since the first alpha.
- [`changelog/unreleased.md`](changelog/unreleased.md): what has changed on `main` since the current download.
- [`ISSUES.md`](ISSUES.md): every request so far with its status, including what is planned.
- Found a bug, or missing something? [Open an issue](https://github.com/TianyuDu/posterior/issues).

## Project layout

```
src/main/          Electron main process
  agents.ts        one driver per CLI: interactive launch, print-mode flags + output parser
  terminals.ts     real terminals (node-pty) with a headless xterm mirror
  transcripts.ts   reads finished replies and token counts from each CLI's session files
  models.ts        model and effort lists from each CLI's local config
  orchestrator.ts  fan-out, seats, stop, administrator
  prompts.ts       panelist prompt, administrator prompt + JSON schema
  env.ts           login-shell PATH, strips nested Claude Code session vars
  devWindow.ts     in development, how the window was left, for the dev server's next restart
  store.ts         runs + settings on disk
  quota.ts         plan usage and the signed-in account, as each CLI reports them
  updates.ts       asks the npm registry whether a CLI has a newer version
src/preload/       typed IPC bridge
src/shared/        types; estimates.ts pools numeric estimates; consensus.ts holds the consensus scale and the counts; usage.ts adds up tokens and prices them
src/renderer/      React UI (composer with seats, terminals, administrator, consensus score, matrix, estimates)
build/             icon (icon.svg → `npm run icon` → icon.png, icon.icns)
scripts/           icon renderer; node-pty install fix
docs/              the pictures on this page
changelog/         what changed since the last release
ISSUES.md          one short issue per request
```

## License

MIT. See [LICENSE](LICENSE).
