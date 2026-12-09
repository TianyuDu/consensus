# Issues

One short issue per request, newest last. Status: **done**, **in progress** or **planned**.

## #1 Mac app: a panel of agent CLIs and an administrator (done, 2026-12-01)

Send one question to the local agent CLIs (Claude Code, Codex, Gemini, Kimi), each signed in with the user's own account. An administrator agent merges the anonymised answers into a summary, a list of disagreements and a factor × model matrix: each cell is the rank that model gave the factor, or "missing". Built as a Mac app (Electron + React).

## #2 Research mode with web search (done, 2026-12-01)

Panelists can search the web and cite sources. Limitation: under some managed (enterprise) Codex policies, search is limited to cached results, and those searches can time out.

## #3 Integrate Kimi Code (done, 2026-12-01)

Kimi driver, verified live as panelist and administrator. As administrator it uses "high" thinking effort: about 1 minute instead of 8 at the default "max".

## #4 Run the agents interactively in terminals, like Orca (done, 2026-12-01)

Kimi Code's guidelines say subscriptions are for interactive use only. Each CLI will run in its normal interactive interface in a real terminal pane (node-pty + xterm.js), and the administrator will too. Answers are read from each CLI's own session files. The background (print-mode) runner stays as an option. Trust and permission prompts are flagged in the pane and never answered by the app. Verified live with Claude, Codex and Kimi.

## #5 Git repository with a README (done, 2026-12-01)

`git init -b main`. The first commit contains only `README.md`.

## #6 Keep an issue log (done, 2026-12-01)

This file. Every new request gets a short issue here.

## #7 Several models and efforts from the same provider (done, 2026-12-01)

Let one panel include, for example, Claude Opus at high effort alongside Claude Sonnet at low effort, or Kimi K2.8 alongside K3. Each panelist becomes a slot: CLI + model + effort, and the matrix columns name the model and effort.

| CLI | Model | Effort |
|---|---|---|
| Claude Code | `--model` | `--effort` (low, medium, high, xhigh, max) |
| Codex | `-m` | `-c model_reasoning_effort=…` |
| Kimi Code | `-m` | `KIMI_MODEL_THINKING_EFFORT` (low, high, max) |

Two slots of the same CLI need separate workspace folders, so the app can tell their session files apart.

## #8 Choose models, efforts and run mode on the main panel (done, 2026-12-01)

Make #7's choices available directly in the composer, not hidden in Settings. Each agent chip shows its model and effort and opens a small menu, and "Add another" puts a second seat from the same CLI on the panel. The administrator gets the same control. A Terminals / Background switch sits next to Research / Knowledge (#4).

## #9 Clearer administrator control (done, 2026-12-01)

The gavel icon doesn't explain what the administrator is. Label the composer control in words ("Administrator: Claude Code"), give it a tooltip that says what it does, and use a header icon that suggests "collects answers into a report".

## #10 Show each provider's plan quota (done, 2026-12-01)

Every panel draws on your subscription limits (Claude, ChatGPT/Codex, Kimi Code). Show how much of each plan's quota is used, and when it resets, next to the agents. Sources, without touching login tokens: Claude Code's status-line `rate_limits` (session-only `--settings`), Codex's session files, and Kimi's local protocol server (`kimi web --port 0 --json` → `/api/v1/oauth/usage`). Shown under each agent in the sidebar.

## #11 Check the repository is safe to make public (done, 2026-12-01)

Audited the 47 files a push would include, plus the commit metadata. No API keys, tokens, credentials or local paths. Hardened `.gitignore` (env files, keys, signing certificates, local Claude settings). Left for the owner to decide: their name as author/copyright, and the author email and session link in the first commit.

## #12 Publish on GitHub (done, 2026-12-07)

Published the repository on GitHub with an MIT `LICENSE`. Retook the README screenshots first, from a fresh profile in background mode (so no terminal shows an account or folders) with explicitly chosen models. There is no `.dmg` release yet: the app is ad-hoc signed and not notarised, so other Macs would block it until the user allows it in System Settings.

## #13 Alpha release (done, 2026-12-07)

Publish a downloadable build as a GitHub pre-release, `v0.1.0-alpha.1`: an ad-hoc signed `.dmg` for Apple Silicon, with steps for getting past Gatekeeper in the README and the release notes. The app now leaves out node-pty's Windows binaries (58 MB), which a Mac never loads.

## #14 Handoff note for another machine (done, 2026-12-08)

A single dated note, `agent_memory/2026-12-08-handoff.md`, lets an agent on another machine continue the work. It covers where things stand, the owner's rules, setup, how the code fits together, how to check changes, the release steps, lessons learned and the feature ideas still waiting for a decision.
