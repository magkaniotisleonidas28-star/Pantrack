# Browser protections — local evidence

Recorded: 2026-11-30. Branch: `workstream-c/security-headers`, based on `main`
at `4e9fc24`. It is **local evidence only**: nothing was deployed. It is the
second small fix from the owner's product review of 2026-11-28
([list](CAFE_ACCOUNT_ROADMAP.md)).

## The finding

The development site sent none of the usual browser security headers. For
example, another website could show Pantrack inside its own page and trick
someone into pressing a button.

## What changed

- **Pages and API answers** get headers in
  [one place](../src/lib/security-headers.ts), used by
  [the Worker](../src/worker.ts):

| Header | Effect |
| --- | --- |
| Content-Security-Policy | Only Pantrack's own scripts run. Inline ones need a random code that changes with every request. The page can only contact Pantrack, can't embed other sites and can't be embedded |
| X-Frame-Options | The same embedding rule for older browsers |
| Strict-Transport-Security | Browsers use HTTPS for a year. Sent over HTTPS only, for this address only |
| X-Content-Type-Options | A file is never treated as another type |
| Referrer-Policy | Pantrack addresses aren't passed to other sites |
| Permissions-Policy | No camera, microphone, location, payment or USB access. Choosing a waste photo is a file picker and still works |
| Cross-Origin-Opener-Policy, Cross-Origin-Resource-Policy | Other sites can't reach Pantrack's window or load its files |

- **Files served without the Worker** get theirs from
  [`_headers`](../public/_headers). vinext writes its own long-cache rule only
  when that file is missing, so the rule is included there.
- **Caller-sent values are replaced.** A request can't choose the random code.
- **The local development server** allows its own inline scripts. The built
  site doesn't.

Inline styles stay allowed, because menus and dialogs position themselves with
them. There is no migration, API or permission change. Going back is reverting
the change; browsers then keep requiring HTTPS for up to a year, which the
site already uses.

## Tests

[`tests/security-headers.mjs`](../tests/security-headers.mjs): the policy; a
new code for each request; callers can't set it; method, body, cookies,
redirects and empty answers kept; no HTTPS rule on plain HTTP; the `_headers`
file.

[`pnpm headers:check`](../scripts/security-headers-check.mjs) runs the
**built** Worker in Cloudflare's local simulator, over HTTPS with a throwaway
certificate, a fresh database and a pretend sign-in provider. Every other
outside request is refused. In Chrome it:
- checks the headers on pages, a 404, an API refusal and static files;
- signs in, creates a café and opens 26 screens and sub-pages, a menu, a
  dialog and dark mode;
- saves an order and exports its CSV, then downloads a purchase-order draft as
  PDF and Excel;
- finds no blocked item and no page error in all of that;
- then tries an injected script, an injected image handler, a request to
  another site and showing Pantrack inside another page: all are blocked.

With the code not passed to the app, the check fails, as it should. It needs a
build and a local browser, so it is run separately from `pnpm test`.

## Verification

Run in this worktree with the source staged and unchanged throughout:

| Check | Result |
| --- | --- |
| `pnpm typecheck` | Passed |
| `pnpm test` | Passed, 198 suites |
| `pnpm db:check` | Passed; no new migration |
| `pnpm build` | Passed |
| `pnpm db:migrate:local` | Passed |
| `pnpm test:local` | Passed |
| `pnpm a8:check:browser` | Passed |
| `pnpm headers:check` | Passed: 26 screens, no violations |

## Not covered

- **Hosted use.** After a release, check the headers on the live address.
- **Clover connection and Stripe card setup** leave Pantrack for another
  site. They were not run; the policy doesn't limit where a page can go.
- Safari and Firefox.
