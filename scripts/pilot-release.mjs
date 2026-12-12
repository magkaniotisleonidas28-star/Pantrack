// What a pilot release must look like (pilot.pantrack.app). Used by
// scripts/deploy-pilot.mjs and tested by tests/pilot-release.mjs.

export const PILOT_WORKER = 'pantrack-pilot';
export const PILOT_HOST = 'pilot.pantrack.app';
export const PILOT_DATABASE = {
  binding: 'DB',
  database_name: 'pantrack-pilot-db',
  database_id: '38089397-e15d-4314-a677-510b1475cf08',
};
/** The only settings the pilot runs with. Secrets are entered in Cloudflare. */
export const PILOT_VARS = {
  APP_ORIGIN: 'https://pilot.pantrack.app',
  PANTRACK_EXACT_INVENTORY_PREVIEW: 'enabled',
  // Sales import with the café's own token (decision 0018). Nothing is read
  // until the owner chooses Start importing sales from now.
  PANTRACK_CLOVER_SYNC_ENABLED: 'enabled',
  // One account per café with PINs (decision 0013, step S6).
  PANTRACK_CAFE_ACCOUNTS: 'enabled',
  CLOVER_ENVIRONMENT: 'production',
  // Photo waste with the owner's OpenAI key (secret OPENAI_WASTE_API_KEY).
  PANTRACK_WASTE_READER: 'openai',
};
/** The Worker's 10-minute Clover sales check (src/worker.ts). */
export const CLOVER_CRON = '*/10 * * * *';
/** CI jobs that must have passed for the exact commit. */
export const REQUIRED_CHECKS = ['Checks (ubuntu-latest)', 'Checks (windows-latest)'];

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sameEntries = (a, b) =>
  same(
    Object.entries(a).sort(([x], [y]) => x.localeCompare(y)),
    Object.entries(b).sort(([x], [y]) => x.localeCompare(y)),
  );

/**
 * Problems with the Worker config a pilot build produced, or [] when it targets
 * only the pilot: its Worker, custom domain and database, its settings, no
 * schedule, and no workers.dev or preview address.
 */
export function pilotBuildProblems(config, { stockSummaryTrial = false } = {}) {
  const problems = [];
  if (!config || typeof config !== 'object') return ['The build produced no Worker config.'];
  if (config.name !== PILOT_WORKER) problems.push(`Worker is ${config.name}, not ${PILOT_WORKER}.`);
  if (config.targetEnvironment !== 'pilot')
    problems.push('The build did not target the pilot environment.');
  if (!sameEntries(config.vars ?? {}, PILOT_VARS))
    problems.push('Settings differ from the pilot settings.');
  const databases = (config.d1_databases ?? []).map(({ binding, database_name, database_id }) => ({
    binding,
    database_name,
    database_id,
  }));
  if (!same(databases, [PILOT_DATABASE])) problems.push('Database is not only pantrack-pilot-db.');
  if (!same(config.routes ?? [], [{ pattern: PILOT_HOST, custom_domain: true }]))
    problems.push(`Address is not only the ${PILOT_HOST} custom domain.`);
  // The 10-minute Clover check (decision 0018), plus the stock summary on a trial.
  const crons = stockSummaryTrial ? [CLOVER_CRON, '*/15 * * * *'] : [CLOVER_CRON];
  if (!same(config.triggers?.crons ?? null, crons))
    problems.push(
      stockSummaryTrial
        ? 'The trial pilot must have only the Clover check and the stock summary schedule.'
        : 'The pilot must have only the 10-minute Clover check.',
    );
  if (config.workers_dev !== false || config.preview_urls !== false)
    problems.push('workers.dev and preview addresses must be off.');
  for (const key of ['kv_namespaces', 'r2_buckets', 'queues', 'services', 'durable_objects'])
    if (Array.isArray(config[key]) ? config[key].length : config[key]?.bindings?.length)
      problems.push(`Unexpected ${key} binding.`);
  return problems;
}

/** Whether every required CI job finished successfully for this commit. */
export function ciProblems(checkRuns) {
  return REQUIRED_CHECKS.flatMap((name) => {
    const run = checkRuns.find((entry) => entry.name === name);
    if (!run) return [`CI job "${name}" has not run for this commit.`];
    if (run.status !== 'completed') return [`CI job "${name}" is still ${run.status}.`];
    if (run.conclusion !== 'success') return [`CI job "${name}" ended ${run.conclusion}.`];
    return [];
  });
}

/** Wrangler reports no unapplied migrations for the pilot database. */
export const migrationsUpToDate = (output) => /No migrations to apply/.test(output);

/** The one Worker version ID a `wrangler versions upload` printed. */
export function uploadedVersion(output) {
  const ids = [...output.matchAll(/Worker Version ID:\s+([0-9a-f-]{36})/g)].map((m) => m[1]);
  return ids.length === 1 ? ids[0] : null;
}
