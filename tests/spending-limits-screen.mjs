import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Wiring pins for the owner spending-limits screen. Real behavior is proved by the served
// browser check (pnpm cart:spending-limits:check) against the fictional local preview.
const panel = readFileSync('src/components/workspace/spending-limits.tsx', 'utf8'),
  workspace = readFileSync('src/components/workspace/workspace.tsx', 'utf8');
assert.match(
  workspace,
  /\.\.\.\(role==='owner'&&limitsEnabled\?\[\{value:'spending-limits',label:'Spending limits',icon:Gauge,group:'Settings'\}\]:\[\]\)/,
  'Menu entry for owners with the preview on only',
);
assert.match(
  workspace,
  /\{role==='owner'&&<SpendingLimitsPanel key=\{companyId\+'limits'\} companyId=\{companyId\} active=\{tab==='spending-limits'\} onEnabledChange=\{setLimitsEnabled\} onDirtyChange=\{setLimitsDirty\}\/>\}/,
  'Mounted for owners only',
);
assert.match(workspace, /registryDirty\|\|limitsDirty\|\|/, 'Unsaved limits count as unsaved work');
assert.match(
  panel,
  /fetch\(`\/api\/po-cart-spending-limits\?companyId=\$\{encodeURIComponent\(companyId\)\}`/,
);
assert.match(
  panel,
  /if\(!\(e instanceof LimitsRequestError&&\[403,404\]\.includes\(e\.status\)\)\)setError/,
  'Preview off or non-owner hides the screen quietly',
);
// Spending-limit confirmation uses the existing endpoint, then resends the identical request.
assert.match(
  panel,
  /fetch\('\/api\/auth',\{method:'POST',headers:\{'Content-Type':'application\/json'\},body:JSON\.stringify\(\{action:'reauthenticate',password\}\)\}\)/,
);
assert.match(
  panel,
  /if\(failure\.code==='reauthentication_required'\)\{setConfirming\(failure\.message\);/,
);
assert.match(
  panel,
  /if\(confirmed&&pending\.current\)await send\(pending\.current\);/,
  'Same operation identity after confirmation',
);
assert.match(panel, /finally\{setPassword\(''\);/, 'The password is cleared after every attempt');
// The café time zone needs only the Owner-level session: no password travels with it, and
// this device's zone is preselected (and not unsaved work) until the owner saves one.
assert.doesNotMatch(panel, /zonePassword|set_time_zone'\)\{/, 'No password path for the zone');
assert.match(panel, /setZone\(next\.timeZone\?\.timeZone\?\?deviceTimeZone\(\)\)/);
assert.match(
  panel,
  /baseline=JSON\.stringify\(\[formOf\(status\?\.limits\?\?null\),zoneOf\(status\)\]\)/,
);
assert.match(panel, /<NativeSelect required value=\{zone\}/, 'The zone is a selection');
assert.match(panel, /autoComplete="current-password"/);
// An uncertain save is retried with the same body, never a new operation identity.
assert.match(
  panel,
  /onClick=\{\(\)=>pending\.current&&void send\(pending\.current\)\}>Retry the same save/,
);
assert.equal(
  (panel.match(/operationId:crypto\.randomUUID\(\)/g) ?? []).length,
  2,
  'New identities only for new limit and time-zone saves',
);
assert.doesNotMatch(
  panel,
  /localStorage|sessionStorage/,
  'No limits or passwords kept in browser storage',
);
// The screen states that Pantrack cannot limit a supplier's own checkout.
assert.match(panel, /\{status\?\.notice\}/);
console.log(
  'PASS: spending-limits screen is owner-only and preview-gated, confirms passwords with the same saved intent, preselects the device time zone without a password, clears the password, retries uncertain saves exactly and stores nothing in the browser.',
);
