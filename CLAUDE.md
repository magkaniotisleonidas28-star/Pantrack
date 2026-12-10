# Pantrack instructions for Claude

Follow every rule in AGENTS.md, imported here:

@AGENTS.md

## Browser tests

Use the Playwright plugin's browser tools (`mcp__plugin_playwright_playwright__*`)
for every interactive browser test or screen check. Do not test with Claude in
Chrome, the built-in browser pane, or computer use. Repeatable checks stay in
the repository's `playwright-core` scripts.
