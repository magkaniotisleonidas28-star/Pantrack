// The pilot release setup: the repository's `pilot` Wrangler environment and
// the checks scripts/deploy-pilot.mjs makes before releasing. Local only; it
// contacts no Cloudflare or GitHub service.
import assert from 'node:assert/strict';
import { unstable_readConfig } from 'wrangler';
import {
  PILOT_VARS,
  ciProblems,
  migrationsUpToDate,
  pilotBuildProblems,
  uploadedVersion,
} from '../scripts/pilot-release.mjs';

// What the build writes to dist/server/wrangler.json with CLOUDFLARE_ENV=pilot.
const pilot = {
  ...unstable_readConfig({ config: 'wrangler.jsonc', env: 'pilot' }),
  targetEnvironment: 'pilot',
};
assert.deepEqual(pilotBuildProblems(pilot), []);
assert.equal(pilot.name, 'pantrack-pilot');
assert.equal(pilot.vars.CLOVER_ENVIRONMENT, 'production');
assert.equal(
  pilot.vars.PANTRACK_CLOVER_SYNC_ENABLED,
  'enabled',
  'Sales import with the café token',
);
assert.deepEqual(pilot.triggers.crons, ['*/10 * * * *'], 'The 10-minute Clover check only');
assert.equal(pilot.vars.PANTRACK_CAFE_ACCOUNTS, 'enabled', 'The pilot café uses one account');
// Set on the pilot by hand on 2026-12-11; a release must keep it.
assert.equal(pilot.vars.PANTRACK_WASTE_READER, 'openai', 'The pilot keeps the OpenAI waste reader');
// The repository config holds no secrets or café details: only these settings.
assert.deepEqual(Object.keys(pilot.vars).sort(), Object.keys(PILOT_VARS).sort());

// Development retains Clover and adds a separate stock summary trigger.
const dev = unstable_readConfig({ config: 'wrangler.jsonc' });
assert.equal(dev.name, 'pantrack-dev');
assert.deepEqual(dev.triggers.crons, ['*/10 * * * *', '*/15 * * * *']);
assert.equal(dev.d1_databases[0].database_name, 'pantrack-dev-db');
assert.equal(dev.vars.CLOVER_ENVIRONMENT, undefined);
assert.equal(dev.vars.PANTRACK_WASTE_READER, undefined);
assert.ok(pilotBuildProblems({ ...dev, targetEnvironment: undefined }).length >= 4);

// Each way a build could reach beyond the pilot is refused.
const refused = (change, pattern) => {
  const problems = pilotBuildProblems({ ...pilot, ...change });
  assert.ok(
    problems.some((p) => pattern.test(p)),
    JSON.stringify(problems),
  );
};
refused({ name: 'pantrack-dev' }, /not pantrack-pilot/);
refused({ targetEnvironment: undefined }, /pilot environment/);
refused({ vars: { ...PILOT_VARS, PANTRACK_CLOVER_SYNC_ENABLED: 'disabled' } }, /Settings/);
refused({ vars: { ...PILOT_VARS, EXTRA: 'x' } }, /Settings/);
refused({ vars: { ...PILOT_VARS, CLOVER_ENVIRONMENT: 'sandbox' } }, /Settings/);
refused({ vars: { ...PILOT_VARS, PANTRACK_WASTE_READER: undefined } }, /Settings/);
refused(
  { d1_databases: [{ ...pilot.d1_databases[0], database_id: dev.d1_databases[0].database_id }] },
  /Database/,
);
refused({ d1_databases: [...pilot.d1_databases, dev.d1_databases[0]] }, /Database/);
refused({ routes: [{ pattern: 'pantrack.app', custom_domain: true }] }, /Address/);
refused({ triggers: { crons: [] } }, /only the 10-minute Clover check/);
refused({ triggers: {} }, /only the 10-minute Clover check/);
refused({ triggers: { crons: ['*/5 * * * *'] } }, /only the 10-minute Clover check/);
refused({ triggers: dev.triggers }, /only the 10-minute Clover check/);
const trial = { stockSummaryTrial: true };
const withSummary = { ...pilot, triggers: { crons: ['*/10 * * * *', '*/15 * * * *'] } };
assert.deepEqual(pilotBuildProblems(withSummary, trial), []);
assert.match(pilotBuildProblems(withSummary).join(), /only the 10-minute Clover check/);
assert.match(pilotBuildProblems(pilot, trial).join(), /Clover check and the stock summary/);
assert.match(
  pilotBuildProblems({ ...pilot, triggers: { crons: ['*/15 * * * *'] } }, trial).join(),
  /Clover check and the stock summary/,
);
assert.match(
  pilotBuildProblems(
    { ...withSummary, vars: { ...pilot.vars, PANTRACK_CLOVER_SYNC_ENABLED: 'disabled' } },
    trial,
  ).join(),
  /Settings/,
);

refused({ workers_dev: true }, /workers\.dev/);
refused({ preview_urls: true }, /preview/);
refused({ r2_buckets: [{ binding: 'FILES', bucket_name: 'x' }] }, /r2_buckets/);
assert.deepEqual(pilotBuildProblems(null), ['The build produced no Worker config.']);
// Key order in the settings doesn't matter.
assert.deepEqual(
  pilotBuildProblems({ ...pilot, vars: Object.fromEntries(Object.entries(PILOT_VARS).reverse()) }),
  [],
);

// CI must have passed on both jobs for the exact commit.
const job = (name, status = 'completed', conclusion = 'success') => ({ name, status, conclusion });
assert.deepEqual(
  ciProblems([
    job('Checks (ubuntu-latest)'),
    job('Checks (windows-latest)'),
    job('Other', 'completed', 'failure'),
  ]),
  [],
);
assert.match(ciProblems([job('Checks (ubuntu-latest)')]).join(), /windows-latest.*has not run/);
assert.match(
  ciProblems([
    job('Checks (ubuntu-latest)', 'in_progress', null),
    job('Checks (windows-latest)'),
  ]).join(),
  /still in_progress/,
);
assert.match(
  ciProblems([
    job('Checks (ubuntu-latest)'),
    job('Checks (windows-latest)', 'completed', 'failure'),
  ]).join(),
  /ended failure/,
);

// Wrangler output the script reads.
assert.ok(migrationsUpToDate('Resource location: remote\n✅ No migrations to apply!'));
assert.ok(!migrationsUpToDate('Migrations to be applied:\n│ 0059_next.sql │'));
const id = '9f73f41a-f392-4bc7-8351-34bceb41702d';
assert.equal(uploadedVersion(`Uploaded pantrack-pilot\nWorker Version ID: ${id}\n`), id);
assert.equal(uploadedVersion('Upload failed'), null);
assert.equal(
  uploadedVersion(`Worker Version ID: ${id}\nWorker Version ID: ${id.replace('9', '8')}`),
  null,
);

console.log(
  'PASS: the pilot release targets only pantrack-pilot, its custom domain and database, with only the 10-minute Clover check (plus the stock summary on a trial) and sales import on for the café token; CI, migration and upload checks refuse anything else.',
);
