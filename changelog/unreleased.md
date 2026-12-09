# Unreleased

Changes since `v0.1.0-alpha.1` (2026-12-07).

## Added

- **A consensus score.** The administrator's report now opens with how far the models agree: a score from 0 to 100, its level (from no consensus to strong consensus) and a sentence on what they agree on and where they differ. Beside it are counts the app takes from the matrix and the estimates itself, to check the score against: the factors every model raised, the factors only one raised, how many models put the same factor first, and how many quantities have a value inside every model's range. A panel saved earlier shows the counts, and gets a score when you run the administrator again. Tried with the administrator running in the background on hand-written panels and on one saved panel: Claude Code rated a panel that agrees 92 and one that gives opposite answers 8. Administrators differ in strictness (74 from Claude Code and 91 from Codex on the same six answers), so compare scores from the same administrator. Not yet tried with a Terminals panel, or with Kimi or Gemini as administrator. (#53)
- **Tokens and estimated cost.** Under its name, each agent's pane shows the tokens its conversation has used and what they would cost at the list price of the same model on its provider's API, for example "20.4k tokens · ≈ $0.15". The panel's header adds up its agents, and the administrator shows its own. Hover for the breakdown. The counts are the ones each CLI records about its own session, and they keep counting while you talk to an agent; panels you ran before get theirs when you open them. The cost is an estimate, since a plan isn't billed per token, and a model with no list price shows its tokens only. In the background, Gemini reports no tokens. Tried with saved Terminals panels from all four agents and with one live Terminals panel run on a stand-in for Claude Code; no real live panel has been run with it yet, and Kimi in the background is untried. (#52)
- **Minimal view.** The eye button at the right of the toolbar (or ⇧⌘M) hides what sits at the right of each header: status words, timers, labels, switches and buttons, the toolbar's own included. Point at a header to bring its details back. Agents that wait for you and failures stay visible, and the choice is remembered. (#50)
- **Collapsible agent panes.** Fold a pane down to its header, or all of them with "Collapse all". Answered panes fold by themselves once a panel has finished. (#36)
- **A banner when an agent waits for you.** A trust or permission prompt is named at the top of the panel, with a button that jumps to that agent's terminal. (#37)
- **Estimates as a spread.** For a question that asks for numbers (speeds, times, costs), each model gives a low, a most likely and a high value with its assumptions. A new Estimates section, above the matrix, draws every model's range, the values inside every model's range and a pooled range, with a table view, the assumptions and "Copy as Markdown". Tried with a live Background panel; not yet with a Terminals panel. (#25)
- **Gemini in terminals, through `agy`.** The Gemini seat runs Google's Antigravity CLI (`agy`) interactively, like the other agents, and falls back to the Gemini CLI (`gemini`) on a Mac without `agy`. Still beta: no full panel has been run with it in the app. (#15, #22, #27)
- **A folder for the agents.** A folder chip on the composer lets the panelists run in a folder you choose and read its files, without changing them. With no folder they run in empty folders, as before. Tried with live Background panels; the folder dialog and Terminals mode haven't been tried by hand. (#31)
- **Signed-in accounts in the sidebar.** Under each agent's name the sidebar shows the account it is signed in as, as the CLI itself reports it: an email for Claude Code and Codex, a nickname for Kimi. Gemini shows none, because `agy` doesn't report its account. If an API key is set in the shell, the Claude Code usage tooltip warns that Claude Code may use the key instead of the plan. (#32)
- **Delete from the history list.** Hover a panel in the sidebar's history and click the bin to delete it, without opening it first. It asks before deleting. Not yet tried in the app. (#35)
- **Hide the sidebar, or just the history.** A button at the top of the sidebar (or ⌘B) hides it and gives the panel the full window; a button in the toolbar brings it back. Click "History" to fold the list of past panels. Both are remembered. Not yet tried in the app. (#38)
- **An "Update available" tag in the sidebar** next to an agent whose CLI has a newer version. Hover its question mark for the command to run in a terminal. Gemini through `agy` is not checked. Not yet looked at in the window. (#43, #44)

## Changed

- **A new look.** The question is now the page's headline, and the administrator's summary reads like a short report; both are set in a serif face. The rest of the window is black, white and grey, so the four agent colours are the only colours on screen. The matrix is drawn like a printed table and grouped by how many models raised each factor, and "not mentioned" is a faint dash instead of a red cell. On a wide window the summary sits beside the matrix, and a folded panel shows as a compact roster. (#19)
- Gemini's seat menu lists the models `agy` offers your account, each with its own effort choices, instead of only a text box. No panel has been run from the app with a chosen Gemini model yet. (#40, #41)
- The example questions under the question box are now four: two that ask for a ranking and two that ask for numbers (a 1-to-10 score and a time estimate). (#39, #42)
- The chip under the question box reads "Web search on" or "Web search off"; it used to read "Research" or "Knowledge". (#17)
- The sidebar shows any extra usage limit Claude Code reports, such as a per-model weekly limit. Claude Code 2.1 reports none, so nothing new appears yet. (#30)

## Fixed

- **Two seats of the same agent in a folder you chose keep their own answers.** In terminals, two Codex seats or two Kimi seats in a chosen folder could each be credited with the other's answer and tokens, and a second Gemini seat could wait forever. Such seats now start one after the other, a few seconds apart, and a waiting pane says which seat it waits for. Tried with stand-ins for Codex and Kimi, and for Gemini against made-up session files; not yet with a real panel. (#55)
- **Codex panes that never finished.** With Codex 0.174 a pane kept running after Codex had answered, so the administrator never got its answer. Checked against the session file of a failed run; a new panel in the app is still to come. (#23)
- The BETA tag on Gemini no longer disappears once Gemini has a seat, and the seat's tooltip keeps Gemini's caveat. (#29)

## For developers

- A handoff note for continuing the work on another machine, and a `CLAUDE.md` that points agent sessions to it. (#14, #20)
- This changelog folder. (#33)
- `--hidden` starts the app with its window off screen and out of the Dock, for automated tests. In development, an app that the dev server restarts while you work in another app no longer comes to the front: its window waits out of sight, in its old place, until you switch to the app. Switching back has been tried only with a stand-in for the switch. (#56)
