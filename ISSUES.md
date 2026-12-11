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

## #15 Run Gemini in terminal mode (in progress, 2026-12-08)

Gemini could only join a panel in Background mode, so the Terminals default greyed it out. It now starts interactively with the question as its first message (`--session-id`, `--prompt-interactive`), and its answer is read from its session file once its screen shows it has finished. Built from Gemini CLI 0.46's source and checked offline; a live run is still to come. Since #22 this is the fallback for machines without `agy`.

## #16 Make research mode more reliable (planned, 2026-12-08)

Codex's web searches can time out, for example when its code-mode host isn't installed, and it then answers from knowledge without saying so. A TODO marks the spot in `src/main/agents.ts`.

## #17 Say plainly what the Research chip does (done, 2026-12-08)

The chip under the question box read "Research" or "Knowledge". It now reads "Web search on" or "Web search off".

## #18 Remember configurations (planned, 2026-12-08)

Requested by the owner; the scope is still to be defined. The composer already restores the last seats and administrator.

## #19 Improve the app's look (done, 2026-12-09)

A visual design pass: black, white and grey chrome so the four agent colours are the only hues, a serif face for the question and the administrator's report, a matrix ruled like a printed table and grouped by how many models raised each factor, fewer boxes and pills, and a two-column report on wide windows. Checked in the app in light and dark, at the smallest and at wide window sizes, with hand-made panels and one live terminal pane. The owner approved the look; the README screenshots predate it.

## #20 Log every request in ISSUES.md (done, 2026-12-08)

Every request the developer makes is logged here, even small ones. A new `CLAUDE.md` tells every agent session to do so.

## #21 Set up and build the app on this Mac (done, 2026-12-08)

Installed the dependencies from the lockfile and checked that typecheck and build pass and that node-pty spawns under Electron. Then packaged `dist/mac-arm64/Consensus.app` for the owner to test.

## #22 Run Gemini through `agy` (in progress, 2026-12-08)

On this Mac the owner uses Gemini through `agy` (Google's Antigravity CLI, 1.5.27), not the `gemini` CLI that #15 was built for. The Gemini seat now runs `agy` and falls back to `gemini` only when `agy` isn't installed. Its reply is read from agy's transcript, and that reader was checked against a real agy run; a full run in the app is still to come.

## #23 Fix Codex hanging (done, 2026-12-09)

Codex's pane kept running after Codex had answered (23 s in the LoRA panel, 4 s in a "testing" panel). Codex 0.174 records the owner's `AGENTS.md` instructions as the first user message in its session file; the reader compared only that message with the question, so it never recognised the file. It now checks every user message. Checked against the real session file of the failed run; a new panel in the app is still to come.

## #24 Default to a full panel across providers (planned, 2026-12-08)

With no saved setup, the composer should start with a full panel: each installed provider's agent offerings (for example several models per provider), not one seat per CLI.

## #25 Show numeric answers as a distribution (done, 2026-12-09)

For a question that asks for numbers (speeds, times, costs), the consensus is now a spread rather than one number: each panelist gives a low, likely and high value with its assumptions, or says it has none, and the administrator lines them up by quantity, copying the panelists' numbers. The app pools them itself (no model call) and draws each model's range, the values inside every range and the pooled range, above the matrix. Checked offline, with a hand-made run and with one live background panel (Claude Code and Codex); terminal mode parses the same way but hasn't had a live run.

## #26 List the open issues (done, 2026-12-09)

The owner asked for the issues still to do. Listed the seven open ones (#15, #16, #18, #19, #22, #23, #24) and the one TODO in the code, which belongs to #16.

## #27 Prefer `agy` for the Gemini seat (done, 2026-12-09)

The owner confirmed `agy` as the preferred Gemini command. This is how #22 already works: the seat runs `agy` whenever it is installed and uses `gemini` only when it is not, unless a command path is set for Gemini in Settings. No code change was needed.

## #28 Run the app locally with live updates (done, 2026-12-09)

The owner wants a copy running on this Mac that picks up new code without a manual restart. Started it in development mode with `npm run dev -- --watch`: screen changes appear at once, and changes to the main process restart the app by themselves.

## #29 Keep the BETA tag on a seated agent (done, 2026-12-09)

The BETA tag on Gemini disappeared once it was given a seat, because only unseated chips drew it. Seat chips now show it too, and their tooltip carries the agent's caveat.

## #30 Show Claude Code's weekly limit for one model (in progress, 2026-12-09)

The owner wants the sidebar to show Claude Code's weekly limit for a single model next to the overall week. Claude Code 2.1 passes only the 5-hour and 7-day limits to its status line, with no per-model limit, and the app may not read login tokens to ask for it. The reader now shows any extra window Claude Code passes (for example `seven_day_opus` as "Week (Opus)"); getting the number today needs another source, such as reading `/usage` from a Claude terminal, which is the owner's call. Tried on 2026-12-09: `/usage` lists "Current session" and "Current week (all models)" only; no line for a single model. Its per-model breakdown was unavailable at the time (rate limited), so one more look is needed before building a reader.

## #31 Choose the folder the agents run in (done, 2026-12-09)

A folder chip on the composer opens the system's folder dialog, like the picker in Claude Code and Codex. The panelists then run in that folder and may read its files, without changing them; with no folder they run in empty folders, as before. Checked with live background panels (Claude Code and Codex each read a test file and left the folder unchanged); the dialog itself and terminal mode haven't been tried by hand.

## #32 Show each agent's signed-in account in the sidebar (done, 2026-12-09)

The sidebar now shows who each CLI is signed in as, under its name, asked from the CLI itself: `claude auth status`, Codex's app server (`account/read`) and Kimi's local server (a nickname, since Kimi signs in by phone). `agy` has no command that reports its account, so Gemini shows none. Checked from a script and in the app on a test profile.

## #33 Keep a changelog for release notes (done, 2026-12-09)

A new `changelog/` folder logs what changed in the app, for writing release notes. `unreleased.md` lists everything since `v0.1.0-alpha.1` under Added, Changed and Fixed, with issue numbers; `README.md` there says how to add an entry and what to do at a release. `CLAUDE.md` now tells every session to add an entry when a change lands.

## #34 Link `AGENT.md` to `CLAUDE.md` (done, 2026-12-09)

`AGENT.md` is now a symbolic link to `CLAUDE.md`, so agents that look for that name read the same rules.

## #35 Delete a panel from the history list (done, 2026-12-09)

The owner asked for a way to delete previous conversations and where they are stored. Each history entry now shows a delete button on hover; it asks first, then removes the saved panel. Typechecked, not yet tried in the app.

## #36 Collapse agent panes (done, 2026-12-09)

Each agent pane can fold down to its header, and "Collapse all" folds them together. Panes of agents that answered fold by themselves once the panel has finished, so the summary comes first. Checked in the app with a finished panel only.

## #37 Flag agents that wait for the owner (done, 2026-12-09)

When an agent shows a trust or permission prompt, a banner at the top of the panel now names it and jumps to its terminal, and its pane gets a highlighted border and never folds. The detection itself is unchanged. Seen working with Claude Code's folder-trust prompt.

## #38 Hide the sidebar and the History list (done, 2026-12-09)

The owner wants the side panel hideable, and the History list inside it hideable on its own. The sidebar now hides with a button at its top or ⌘B and comes back from a toolbar button; clicking "History" folds the list. Both are remembered. Typecheck passes; not yet tried in the app.

## #39 More varied example questions (done, 2026-12-09)

The three example questions under the question box all asked for ranked factors. They are now one factors question, one that asks for numbers (which shows the estimates view) and one judgement call where models may disagree.

## #40 List Gemini's models in the seat menu (done, 2026-12-09)

Gemini's seat menu offered only "Default" and a text box, because the app had no model list for it. It now asks `agy` (`agy models`) and lists what it reports; the effort is part of each model's name. Checked that the list reaches the app, not yet by running a panel with a chosen model.

## #41 Choose Gemini's model and effort separately (done, 2026-12-09)

Gemini's seat menu listed every model and effort pair as one entry (20 rows). It now lists each model once, with its efforts in the Effort section, like the other agents; `agy` takes the two as separate flags. Checked the grouping and the flags with `agy`; the menu has not been looked at in the window.

## #42 Examples: some rankings, some numbers (done, 2026-12-09)

The owner wants the example questions split between ones that ask for a ranking and ones that ask for a number or score. There are now four: two rankings, a 1-to-10 score and a time estimate.

## #43 Tag agents that have an update (done, 2026-12-09)

The sidebar now shows an "update" tag next to an agent's version when a newer one is published; its tooltip gives the new version and the command to install it. The latest versions come from the public npm registry (package name only), so Gemini through `agy`, which isn't on npm, is never tagged. Checked the lookup and comparison; the tag has not been looked at in the window.

## #44 Reword the update tag (done, 2026-12-09)

The tag now reads "Update available" and carries a question mark; hovering it says the update has to be run in a terminal and gives the command. Not yet looked at in the window.

## #45 Keep the changelog rule in `CLAUDE.md` (done, 2026-12-09)

The owner asked that `CLAUDE.md` tell every session to record added features in a changelog. The rule was already there, added with #33, so nothing changed.

## #46 Link `AGENTS.md` to `CLAUDE.md` too (done, 2026-12-09)

The owner asked again for an `AGENT.md` that links to `CLAUDE.md`; that link exists since #34. Added `AGENTS.md` as a second link, because Codex and several other agents read that name.

## #47 Commit and push finished work automatically (done, 2026-12-09)

The owner wants finished work committed, pushed and merged into `main` without being asked each time. Rule 4 in the handoff note and `CLAUDE.md` now say so, and everything done on 2026-12-09 was committed and pushed.

## #48 Say what the app's motivation headline is (done, 2026-12-09)

The owner asked for the app's motivation headline. Nothing carries that name: the composer's headline is "Ask the panel", and the README makes the case with "Any single model has blind spots". Nothing changed.

## #49 Furnish the GitHub page and publish it (done, 2026-12-10)

The owner wanted the repository's page on GitHub furnished a bit more, then published. The README got a header with the icon, badges and links, pictures of the panel, the whole matrix and the estimates chart, the example questions and a status section; the About box got topics. The page became public with the repository on 2026-12-10 (#75), and it answers without a login at the repository's new address (#73).

## #50 A minimal view (done, 2026-12-09)

The owner wanted a small toggle for a minimalist view that hides the details at the top right. An eye button at the right of the toolbar (⇧⌘M) now hides what sits at the right of each header (status words, timers, labels, switches and buttons) until the pointer or keyboard focus reaches that header; waiting agents and failures stay visible. Checked in the app with hand-made panels.

## #51 Put the motivation headline on the GitHub page (done, 2026-12-09)

The owner wants the motivation headline from #48 on the repository's page. The README now carries it right under the title: "Any single model has blind spots. Ask the panel." The header that #49 is building has the same line; the About box is unchanged.

## #52 Tokens used and estimated cost on the panel (done, 2026-12-09)

The owner wanted each agent's card in the folded panel to show the tokens it used and what they would cost. A line under each agent's name now shows both, the panel's header adds up its agents, and the administrator shows its own; the counts are the ones each CLI records about its own session, and runs saved earlier get theirs when they are opened. The cost is an estimate at the providers' API list prices (`src/shared/usage.ts`, read on 2026-12-09), since a plan isn't billed per token; where Claude Code gives its own figure, that one is shown, and the table matches it to the cent. Checked against the session files of three saved panels, with a live Terminals panel run on a stand-in for Claude Code, and with one real print-mode call each to Claude Code and Codex; Kimi in the background is untried, and Gemini reports no tokens there.

## #53 A consensus score on the administrator's report (done, 2026-12-09)

The owner wanted a consensus score that tells the user how far the panel agrees, perhaps reported by the administrator. The administrator now rates agreement from 0 to 100 on a fixed scale of five levels and gives its reason in a sentence, and the report opens with that score beside counts the app takes from the matrix and the estimates itself, as a check on it. Checked offline, with hand-made panels in the app, and with ten live administrator runs in the background: Claude Code rated a panel that agrees 92 and one that splits 8, while on one saved panel of six answers it gave 74 and Codex 91, so scores compare only within one administrator; terminal mode, Kimi and Gemini as administrator are untried.

## #54 Lead the About box with the motivation headline (done, 2026-12-09)

The owner approved putting the headline from #51 in the repository's About box too. Its description now reads "Any single model has blind spots. Ask the panel. A Mac app that asks a panel of AI agents the same question and has an administrator collect their answers." This is a setting on GitHub, so no file changed.

## #55 Seats of one CLI that share a folder follow their own conversation (done, 2026-12-09)

Found while checking #52: when two Codex, Kimi or Gemini seats run in a folder the owner chose, they send the same prompt from the same folder, so the app could attach a seat to the other seat's conversation and credit its answer and tokens to the wrong model; a second Gemini seat could be left without an answer. The owner asked for the fix. In terminals those seats now start one at a time: the next one starts once the one ahead has been matched to its conversation, and its pane says which seat it waits for. Reproduced, then checked, with stand-ins for Codex and Kimi in a test copy of the app, and for Gemini against made-up session files; no real panel has been run with it yet.

## #56 Keep windows off the screen the owner is looking at (done, 2026-12-09)

The owner works on the same Mac while agents test, and asked that every agent be told: the app's window must not pop up on the screen they are looking at, because it pulls them out of their other work. Two things did that today: test copies of the app, which agents launched in front of them dozens of times, and the dev app, which came back in front each time a change to the main process landed. `CLAUDE.md` and rule 8 of the handoff note now tell agents to start test copies with `--hidden`, a new switch that keeps the window off screen and the app out of the Dock, and to open nothing else on the owner's screen; the eight sessions open in this repo were sent the rule (one will read it once its question to the owner is answered), and a dev app restarted while the owner is in another app now waits out of sight until they switch to it. Checked with hidden copies driven through Playwright and the DevTools protocol, under a throwaway dev server with the calls that show a window recorded instead of made, and by the owner's own dev app restarting out of sight when this landed; really switching back to a restarted app is untried, since it would have taken the owner's keyboard.

## #57 A liquid glass look (done, 2026-12-09)

The owner wanted the app restyled in the liquid glass style of recent macOS. The window is now a sheet of frosted glass over the desktop: the sidebar floats in it as a pane of clearer glass, the toolbar's controls sit in glass capsules that the page scrolls under and fades behind, and the question box, chips, buttons, menus and the settings sheet are panes of glass; the report stays on paper, and the look from #19 keeps its three voices, its ink accent and its printed-table rules. Checked in a hidden test copy on hand-made panels, in light and dark and with Reduce Transparency and Increase Contrast. A hidden window has no desktop behind it, so how the system's blur shows through was judged over a stand-in picture, and neither that nor how smoothly the page scrolls has been seen in a window on screen. The README's picture of the whole window still shows the look before this.

## #58 Keep the glass see-through in the background (done, 2026-12-09)

After #57 the owner asked that the window stay see-through while another app is in front. macOS otherwise draws the blur behind an inactive window flat, so the glass would show the desktop only while Consensus is the active app; the window now keeps its blur either way (`visualEffectState: 'active'`). Checked that the app starts and draws with it in a hidden test copy, which shows no blur, so the effect itself is still to be seen in a window on screen. Landing it restarted the owner's dev app once, after checking that no agent was running.

## #59 Retake the README pictures in the glass look (done, 2026-12-09)

After #57 the README still showed the look before it. The owner asked for its three pictures (the whole window, the matrix, the estimates) to be retaken in the glass look, from live panels. They come from two Background panels (Claude Code `opus` and `sonnet`, and Codex) run in a hidden test copy, flattened onto white and converted to sRGB as the handoff note says. On white the glass shows its shapes, rims and shadows but nothing shows through it. The owner was also shown the first picture over a made-up desktop, which shows the glass better but guesses at the system's blur, and chose to keep the white one.

## #60 Launch the latest version for the owner to review (done, 2026-12-09)

The owner asked to have the latest version launched so they can review the glass look of #57 and #58 on screen, which no agent has seen: test copies run hidden. Their dev server was not running, so the current `main` was built and opened in a normal window, on their own data rather than a test profile, and left for them to use; the agent only checked that the window came up and does not drive it. It is a plain build with no hot reload. The owner reviewed it and said the glass looks right.

## #61 A new app icon (done, 2026-12-09)

With the glass look in place the owner felt the app needed a new icon. Three candidates in the same style were drawn (lenses that overlap, drops that run together, a round table seen from above) and the owner chose the first: four lenses of glass in the agents' colours on a tile of ink, white where all four overlap, with a check. It is now the app icon and the mark in the window; the icon script leaves the check out of the 16 and 32 px sizes, and the drawing's filters work in sRGB, which removes the steps the old icon had in its dark gradient. Checked in a hidden test copy in light and dark; the Dock icon itself has not been seen on screen. In the README's first picture the mark was replaced by pasting the new one, captured from the app, over the old, with no new live panel. At the owner's request the copy of the app open on their screen was then quit, with no agent running, and the new build opened in its place.

## #62 The check on the small mark (done, 2026-12-10)

Looking at the relaunched app, the owner asked why the mark on the New panel page has the check in its middle and the one in the sidebar does not. The small one leaves it out on purpose, as the icon does at 16 and 32 px, because the check is too fine to read there; side by side the two look inconsistent. The owner chose to have it on both, so the small mark now carries the check too, drawn larger and heavier so it can be read; the icon's 16 and 32 px sizes stay without it.

## #63 Whether the app has a public website (done, 2026-12-10)

The owner asked whether there is a public-facing website. There is none: no site in the repository, no GitHub Pages site and no homepage link, and the repository itself is still private on GitHub, so its README is the only page and nobody else can see it. Nothing changed.

## #64 A public website (done, 2026-12-10)

The owner asked for a simple public website for the app. It is one static page, `docs/index.html`, with no scripts: the headline, how a panel runs, what the report gives, the README's three pictures, what you need and links to the download and the source, in the app's glass look, light and dark. Checked by rendering it off screen; not seen in a browser, and not online: that needs the repository made public (GitHub Pages can then serve the `docs` folder) or other hosting, which stays the owner's decision.

## #65 What to change before the repository goes public (done, 2026-12-10)

The owner asked whether anything needs changing before they make the repository public. Checked: the 66 tracked files, every version of every file in all 39 commits, the commit metadata, every picture ever committed, the release and its notes, and the GitHub settings. No secret, email address, local path or account appears in any file or picture. What the owner has to decide is in the commits themselves, which editing can't change: each carries the owner's university email address, and their trailers name the Claude models that co-wrote them. A few texts also need fixing (a remark about the owner's Codex policy, a sidebar feature the README describes but the code never drew), the released download could not be inspected because it was built on another Mac, and the README's own warning about the providers' terms and the name shared with an existing product are the owner's call. Nothing was changed.

## #66 Clean the notes before going public (done, 2026-12-10)

After the check in #65 the owner decided: the university email address on the commits and the trailers that name the co-writing model are fine as they are, and so are the plan-usage figures in the pictures and the notes being public. The notes themselves no longer say which Claude models the owner uses (#19, #30 and an idea in the handoff note), nor anything about the owner's Codex policy. Earlier versions of these files, with the old wording, remain in the git history.

## #67 Draw the signed-in account in the sidebar (done, 2026-12-10)

The check in #65 found that the sidebar never drew the account line that #32, the README and the changelog describe: the main process asked each CLI for it, but the part of the sidebar that shows it was never committed. The owner asked for it to be fixed. Each agent's signed-in account now shows under its name, as #32 said. A README picture must not show it; the handoff note says how to leave it out.

## #68 A better name for the app (done, 2026-12-10)

Consensus is also the name of an existing AI search engine for research, whose company filed a trademark for it, so the owner asked for a better name. Candidates were researched for products that already use them and put to the owner; nothing is renamed until they choose. A first round offered Triangulate, Wideband, Plenum and Conclave. The owner then asked for names drawn from the economics literature: Condorcet, Focal Point, Borda, Common Prior, Tâtonnement and Representative Agent. A third round followed the owner's own idea, names about belief: Posterior, Credence, Posteriori, Priors, Sufficient Statistic and Martingale. The owner ruled Martingale out, since a panel's belief is formed in one update and not along a path, and chose Posterior: the belief held after one update on all the evidence.

## #69 Rebuild the download on this Mac (done, 2026-12-10)

The released `.dmg` was built on another Mac and could not be inspected, so the owner wanted it rebuilt. After the rename (#70) the version was set to `0.1.0-alpha.2` and `npm run dist` built `Posterior-0.1.0-alpha.2-arm64.dmg` on the owner's Mac (116 MB, SHA-256 `4ec5064547ed6bef0c99aa4c1d43badd402ee2647be13ba2acadfc7153160272`). Tested from the disk image, hidden and on a fresh profile: the app starts as Posterior 0.1.0-alpha.2 with the bundle id `dev.posterior.app`, finds the four agents, starts a terminal from its main process, carries the new icon and a valid ad-hoc signature, and holds no user name or home path of the Mac it was built on. It is not published: the file is in `dist/`, which is not committed, and the release on GitHub is still `v0.1.0-alpha.1` under the old name until the owner says to publish.

## #70 Rename the app to Posterior (done, 2026-12-10)

The owner chose the name Posterior (#68). The app's name changed everywhere it is shown or built: the window, the menus, the bundle and its id, the download's file name, the README, the website and the notes. The report's consensus score keeps its name, since it measures consensus. Saved panels and settings stay reachable: a Mac that ran the app as Consensus keeps using that data folder, because moving it would leave the agents' saved conversations unable to be reopened; a new install uses a folder named Posterior. Checked in hidden copies with made-up home folders, one holding an old data folder and one empty. The README's first picture shows the sidebar, so the name in it was replaced from a capture of the renamed app, together with the mark, which in the picture still lacked the check of #62. The repository on GitHub still has the old name, which is the owner's to change, and the published download is still the one built as Consensus until #69.

## #71 Publish 0.1.0-alpha.2 (done, 2026-12-10)

The owner said to publish the download rebuilt in #69 as the pre-release `v0.1.0-alpha.2`. The README's Download section now describes it, and the changelog's unreleased list became `changelog/0.1.0-alpha.2.md`. Published as "Posterior 0.1.0-alpha.2" with its tag on commit `ed00d1a`; the size and the SHA-256 that GitHub reports for the file match the tested one. The first release, made under the old name on another Mac, is still on GitHub: removing it is the owner's decision.

## #72 Remove the first release from GitHub (done, 2026-12-10)

The owner said to remove the release made under the old name, "Consensus 0.1.0-alpha.1", whose file was built on another Mac and could not be inspected. It was first turned into a draft, which took it off the Releases page and could still be reversed, because deleting it cannot be undone and no copy of its file was on the owner's Mac. The owner then confirmed, and the release and its file were deleted. The tag `v0.1.0-alpha.1` stays, and the only release is now `v0.1.0-alpha.2`.

## #73 Rename the repository on GitHub (done, 2026-12-10)

The owner said to rename the repository from `consensus` to `posterior`, the last place that showed the old name. It is now `TianyuDu/posterior`: the release and both tags came along, and GitHub redirects the old address. The links in the README, on the website, in the release notes and in the handoff note use the new address, and the owner's checkout fetches and pushes through it. The checkout's folder keeps the old name.

## #74 Relaunch the app under its new name (done, 2026-12-10)

The owner asked for their open copy to be relaunched after the rename. No agent was mid-run, so the old copy was quit and the current build started on screen; its window shows the name Posterior. The owner also asked whether the project is public and where the website is: the repository is still private, and the website is the page in `docs/`, which is not online until GitHub Pages is turned on.

## #75 Make the repository public (done, 2026-12-10)

The owner said to make the repository public. Before the switch the tracked files and the commits made since the check in #65 were scanned again for user names, local paths and email addresses, and none were found. The repository is public: without a login its page, the release and the download answer, the download with the size of the tested file, and the old address redirects. The website is not online yet.

## #76 An icon that reflects the name Posterior (done, 2026-12-10)

The owner asked whether the icon should reflect the new name: the mark of four lenses meeting at a check was drawn for the name Consensus. Three candidates were shown beside it and the owner chose A: the four answers as wide curves of coloured glass, with one narrow white curve rising where they overlap. It is the app icon, the mark in the window, the website's icon and the mark in the README's first picture. The published download, 0.1.0-alpha.2, still carries the old icon.

## #77 A more general opening and a nicer website headline (done, 2026-12-10)

The owner found the README's opening too specific and asked for a nicer headline on the website. The opening no longer leans on one example or on details of the matrix: it says what a panel is, lists what the report tells you in five short points, and explains the name. The headline, on the website and in the README, is now "Ask every model. See what holds up.", with the second line set in the four agent colours on the website. Looked at in an off-screen render, light and dark; not yet seen in a browser.

## #78 Put the website online (done, 2026-12-10)

The owner said to turn on GitHub Pages. It serves the `docs/` folder of `main` at https://tianyudu.github.io/posterior/, over HTTPS. Checked without a login: the page and its four pictures answer, and the page carries the new headline. The README links to it.

## #79 Update the description and website on GitHub (done, 2026-12-10)

The owner asked for the two fields on the repository's page to be updated. The description now opens with the new headline, "Ask every model. See what holds up.", followed by one sentence on what the app does, and the website field points at https://tianyudu.github.io/posterior/.

## #80 A better example for the pictures (done, 2026-12-10)

The owner found the GPU training-time example too narrow and the matrix example not applicable enough, and suggested a bubble tea shop. One question now serves all three pictures: what matters most when opening a bubble tea shop near a US university campus, and what startup cost, monthly revenue and months to break even to expect. It is the first example under the question box; the GPU example gave way to one about learning languages. The pictures were retaken from one live background panel in a hidden copy, with the account lines hidden. The estimates picture shows the first two groups of quantities, since the whole section runs to eight. A slip while landing it: the commit took in a worktree's link to `node_modules`, whose target is a local path, and merging it replaced the checkout's dependencies with that link. The link was removed in the next commit, the dependencies were reinstalled and `.gitignore` now ignores such a link; the owner then had the commits since rewritten and force-pushed, so the path is in no commit on `main`. The earlier commits can still be fetched from GitHub by their ids until GitHub clears them.

## #81 Say on the website that there is no extra cost (done, 2026-12-10)

The owner asked that the website's card "It uses your plans" say there is no extra cost. It is now headed "No extra cost": the app is free and runs on the subscriptions you already pay for, with no API keys and no fee per question, and a panel still counts against those plans' usage limits.

## #82 Show many models in the pictures (done, 2026-12-10)

The owner wants the pictures to show a wide range of models on one panel, naming Fable, Opus, GPT-6.2-astra, Carbon, Neon and Kimi 3.1 pro. Kimi's plan is for interactive use and its terminal asks to trust its folder, so the owner chose five seats without it. The three pictures were retaken from one live background panel with Claude Code (`fable`, `opus`), Codex (`gpt-6.2-astra`) and Gemini (`gemini-4-carbon`, `gemini-4-neon`): the first full panel run with Gemini in the app, and all five answered. In the window picture the five panes wrap onto two rows and the second is cut off, and long model names are shortened in places.

## #83 Keep the headline's colours when it is selected (done, 2026-12-10)

On the website, selecting the headline's second line turned it black, because a selection paints the text in a solid colour over the gradient. Selected, the line now keeps its text see-through under a light highlight, so the four colours stay. Not yet seen in a browser.

## #84 Calibrate the consensus score between administrators (done, 2026-12-10)

The owner approved calibrating the consensus scale of #53, where Claude Code and Codex rated the same six answers 74 and 91. Reference panels in the administrator's prompt (made-up answers with a fixed score each) were tried and not kept: they did not bring the two closer on the test panels, because the gap comes from how each administrator merges the answers into factors, not from how it uses the scale. One fix came out of the test and was kept: Codex had rated a panel with one dissenter among four 18, as if it had split, and now rates it 55. Checked with 16 administrator runs in the background; the final wording was run on the one-dissenter panel and on a true split only.

## #85 Launch the latest version from the local source (done, 2026-12-10)

The owner asked to have the latest version launched from the local source code. No copy of the app was running, so the current `main` (21 commits after 0.1.0-alpha.2) was built in the checkout and opened in a normal window, on their own data, and left for them to use; the agent only checked that the app came up. It is a plain build with no hot reload.

## #86 Is the panel set-up saved each time? (done, 2026-12-10)

Looking at the launched app, the owner asked whether the set-up in the question box is saved. It is: the seats (agent, model and effort), the administrator and the folder are saved on every change and come back at the next launch, and the Terminals or Background choice is kept with the settings. The web search chip is the exception: it starts each new panel from the default in Settings. No code change.

## #87 Remember the web search choice (done, 2026-12-10)

After #86 the owner asked that the web search chip be remembered like the rest of the set-up. The chip now writes to the settings, as the Terminals chip does, so the choice comes back with the next panel and the next launch, and the checkbox in Settings shows the same value. Checked in a hidden copy with a fresh profile: the choice held through a reload, a new panel and a relaunch, both on and off. At the owner's word their open copy was then rebuilt and relaunched: its last panel had finished, so only that panel's idle terminals were closed.

## #88 Why does Gemini show as waiting for you? (done, 2026-12-10)

During a live panel the owner asked why both Gemini seats were flagged "Waiting for you" while they were plainly still working. It is a false alarm: while agy works, its footer reads "esc to cancel" on a line of its own, and `DIALOG_FOOTER` in `terminals.ts` takes "Esc to cancel" for a dialog's footer unless a comma and a number follow, which is the Gemini CLI's form, "(esc to cancel, 12s)". No trust or permission wording is on screen, so the label falls back to "Waiting for you". Nothing else is affected: Gemini takes its question as an argument, and the notice clears when the reply ends. No code change yet; the fix waits for the owner's word.

## #89 Stop flagging a working Gemini as waiting for you (done, 2026-12-10)

After #88 the owner asked for the false alarm to be fixed. `dialogOnScreen` in `terminals.ts` no longer counts agy's footer while it works, "esc to cancel" followed by a gap and its mode and model at the right of the line, unless trust or permission wording is on screen too: agy starts on the question while its trust prompt is still up, and that notice is kept. Checked offline against the screen text from the owner's panel and against the dialogs of the other CLIs; not yet seen in a live panel. At the owner's word their open copy was then rebuilt and relaunched: its last panel had finished, so only that panel's idle terminals were closed.

## #90 How are results gathered from the CLI runs? (done, 2026-12-10)

The owner asked how the app now gathers each CLI's result. In terminal mode it polls each CLI's own session file once a second (`transcripts.ts`) and takes the final text of the latest finished turn; in background mode it parses the CLI's output stream (`agents.ts`). When every seat has ended, the administrator is given the answers under shuffled labels and its JSON is repaired by `normalizeReport()`. No code change.

## #91 Why TypeScript and not Python? (done, 2026-12-10)

The owner asked why the app is written in TypeScript. The record holds no decision on the language: #1 only says it was built as a Mac app with Electron and React. The choice follows from that one: the window is a web page, the terminals in it are xterm.js fed by node-pty, and one language then covers the window, the main process and the types they share. A Python core is possible, but the app would need a bundled interpreter and a second process behind the window. No code change.

## #92 Recommended system requirements on the website (done, 2026-12-10)

The owner asked whether the app has recommended system requirements, and to write some and publish them on the website; none were written down beyond a Mac, Node.js 20+ and the agents. The website and the README now have a Minimum and Recommended table: Apple Silicon, macOS 13 (13.5 for Kimi Code) with the latest recommended, 8 GB of memory and 16 GB recommended, 1 GB of free space and 3 GB recommended, one agent and two or more from different companies recommended, and an internet connection; the README no longer asks for Node.js, which the download doesn't need. The figures come from the minimum macOS of Electron 45 and of each agent, and from the memory of a running seven-agent panel (1.3 GB in all), and the page was checked in off-screen renders, light and dark, at desktop, tablet and phone widths.

## #93 What is built but not yet released? (done, 2026-12-11)

The owner asked what has landed since the last release. Since `v0.1.0-alpha.2` (2026-12-10), `changelog/unreleased.md` holds five changes to the app: the Gemini waiting notice (#89), the consensus score with one dissenter (#84), the remembered web search choice (#87), the new example questions (#80) and the new icon (#76). The other commits since the tag touch only the website, the README, the pictures and the record. No code change.

## #94 Publish 0.1.0-alpha.3 (done, 2026-12-11)

After #93 the owner said to release what has landed since `v0.1.0-alpha.2`: the five changes in the changelog (#76, #80, #84, #87, #89). `Posterior-0.1.0-alpha.3-arm64.dmg` (121 MB, SHA-256 `0dc6eb6ea589b9af402a0609379a41dd14f5529dc3be4571967d316761066c27`) was built on this Mac, smoke-tested from its disk image on a fresh profile, and published as the pre-release "Posterior 0.1.0-alpha.3" with its tag on `2b7e642`; GitHub reports the same size and hash. During the smoke test a check sent to the test copy's main process threw an uncaught error, which put an error dialog on the owner's screen; the copy was closed at once, and the handoff note now says how to write that check so it cannot throw.
