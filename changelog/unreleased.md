# Unreleased

Changes since `v0.1.0-alpha.2` (2026-12-10).

## Fixed

- **Gemini no longer shows "Waiting for you" while it is still answering.** In a terminal, a Gemini seat that was working was flagged as waiting for you, and the banner above the panel counted it. The notice now appears only when Gemini asks something, such as whether to trust its folder. Checked against the text of its screen, not yet in a live panel. (#89)
- **One model that disagrees no longer reads as no consensus.** With Codex as administrator, a panel in which one model departed from the rest on the main answer could score under 20, as if the panel had split down the middle. The administrator is now told that only an answer with no majority behind it counts as a split. In a test with one dissenter among four, Codex's score went from 18 to 55 (partial consensus), and a real split still scores under 20. Tried in the background with Claude Code and Codex as administrator. (#84)

## Changed

- **The web search choice is remembered.** The chip under the question box used to start every new panel from the default in Settings. It now keeps what you last chose, across panels and launches, like the rest of the set-up; the checkbox in Settings shows the same choice. (#87)
- **New example questions.** The first example under the question box is now about opening a bubble tea shop: it asks for a ranking and for numbers, so its report shows both the matrix and the estimates. The question about fine-tuning on GPUs gave way to one about learning languages, and the PhD question is gone. (#80)
- **An icon for the new name.** Each agent's answer is a wide curve of glass in its colour, and one narrow white curve rises where they overlap: the belief after seeing them all. It replaces the four lenses and the check, which were drawn for the name Consensus. The mark in the sidebar and on the New panel page is the same drawing. (#76)
