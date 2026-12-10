# Pantrack instructions for Claude

Follow every rule in AGENTS.md, imported here:

@AGENTS.md

## Browser tests

Use the Playwright plugin's browser tools (`mcp__plugin_playwright_playwright__*`)
for every interactive browser test or screen check. Do not test with Claude in
Chrome, the built-in browser pane, or computer use. Repeatable checks stay in
the repository's `playwright-core` scripts.

## Screen design

Use the frontend-design skill only within the approved Mercury-style look and
the app's existing styles. It must not restyle screens or add new colours,
fonts, or layouts without the owner's approval.

## Library documentation

Check current library documentation with the Context7 tools before using a
library or platform feature (for example vinext, Wrangler, Drizzle, Cloudflare
Workers). Send only library names and short questions, never source code,
secrets, or customer data. If Context7 is not signed in, say so and use the
official documentation instead.
