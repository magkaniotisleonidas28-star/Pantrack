// Releases one commit of `main` to the pilot site, pilot.pantrack.app.
//
//   pnpm deploy:pilot                     dry run of origin/main: changes nothing
//   pnpm deploy:pilot --commit <sha>      dry run of another commit
//   pnpm deploy:pilot --deploy            release origin/main (asks to confirm)
//   pnpm deploy:pilot --deploy --yes      release without the prompt
//   pnpm deploy:pilot --stock-summary-trial validates a separately approved trial config
//
// Every release needs the owner's go-ahead. The script:
// 1. checks Node (.node-version) and that the commit is on origin/main with green CI;
// 2. copies that exact commit to a temporary folder, installs the locked
//    packages and builds it for the pilot (CLOUDFLARE_ENV=pilot);
// 3. checks the built config targets only the pilot (scripts/pilot-release.mjs);
// 4. stops if the pilot database has migrations it hasn't applied. Applying
//    them is a separate, reviewed step;
// 5. runs Wrangler's upload dry run;
// 6. with --deploy only: uploads a version tagged with the commit, sends it all
//    pilot traffic, and checks Cloudflare now serves it.
// Secrets stay as they are in Cloudflare. Schedules and the custom domain are
// not changed by a version deploy.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import {
  PILOT_WORKER,
  ciProblems,
  migrationsUpToDate,
  pilotBuildProblems,
  uploadedVersion,
} from './pilot-release.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const args = process.argv.slice(2);
const deploy = args.includes('--deploy'),
  yes = args.includes('--yes'),
  stockSummaryTrial = args.includes('--stock-summary-trial'),
  commitArg = args.includes('--commit') ? args[args.indexOf('--commit') + 1] : 'origin/main';

class Stop extends Error {}
function stop(message) {
  throw new Stop(message);
}
function run(command, commandArgs, { cwd = repo, env, capture = false, allowFail = false } = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.error) stop(`${command} could not start: ${result.error.message}`);
  if (result.status !== 0 && !allowFail)
    stop(
      `${command} ${commandArgs.join(' ')} failed.${capture ? '\n' + result.stdout + result.stderr : ''}`,
    );
  return { ok: result.status === 0, output: (result.stdout ?? '') + (result.stderr ?? '') };
}
const git = (...gitArgs) => run('git', gitArgs, { capture: true }).output.trim();
const step = (text) => console.log(`\n== ${text}`);

let source = null;
try {
  await release();
} catch (error) {
  console.error(
    `\nPilot release stopped: ${error instanceof Stop ? error.message : (error?.stack ?? error)}`,
  );
  process.exitCode = 1;
} finally {
  // The temporary copy is always removed, even when the release stops.
  if (source)
    run('git', ['worktree', 'remove', '--force', source], { capture: true, allowFail: true });
}

async function release() {
  if (!commitArg || commitArg.startsWith('--')) stop('--commit needs a commit.');
  for (const arg of args)
    if (!['--deploy', '--yes', '--commit', '--stock-summary-trial', commitArg].includes(arg))
      stop(`Unknown option ${arg}. Use --commit <sha>, --deploy, --yes and --stock-summary-trial.`);
  step('Node and commit');
  const wanted = readFileSync(join(repo, '.node-version'), 'utf8').trim();
  if (process.version !== 'v' + wanted) stop(`Use Node ${wanted} (this is ${process.version}).`);
  run('git', ['fetch', '--quiet', 'origin', 'main']);
  const commit = git('rev-parse', '--verify', commitArg + '^{commit}'),
    short = commit.slice(0, 7);
  const onMain = run('git', ['merge-base', '--is-ancestor', commit, 'origin/main'], {
    allowFail: true,
    capture: true,
  }).ok;
  if (!onMain) {
    if (deploy) stop(`${short} is not on origin/main. Only merged commits go to the pilot.`);
    console.log(`Note: ${short} is not on origin/main; this dry run can't be released.`);
  }
  console.log(`Commit ${commit} (${git('log', '-1', '--format=%s', commit)})`);

  step('CI for this commit');
  const slug = git('remote', 'get-url', 'origin')
    .replace(/^.*github\.com[:/]/, '')
    .replace(/\.git$/, '');
  const checks = run(
    'gh',
    ['api', `repos/${slug}/commits/${commit}/check-runs`, '--jq', '.check_runs'],
    { capture: true, allowFail: true },
  );
  const ciIssues = checks.ok
    ? ciProblems(JSON.parse(checks.output))
    : ['Could not read CI results for this commit: push it first, or check `gh auth status`.'];
  if (ciIssues.length) {
    if (deploy) stop(ciIssues.join(' '));
    console.log('Note: ' + ciIssues.join(' '));
  } else console.log('CI passed on Ubuntu and Windows.');

  step('Copy and build the commit for the pilot');
  const work = mkdtempSync(join(tmpdir(), 'pantrack-pilot-release-'));
  run('git', ['worktree', 'add', '--detach', join(work, 'source'), commit], { capture: true });
  source = join(work, 'source');
  {
    run('pnpm', ['install', '--frozen-lockfile'], { cwd: source });
    run('pnpm', ['build'], { cwd: source, env: { CLOUDFLARE_ENV: 'pilot' } });
    const builtConfig = join(source, 'dist/server/wrangler.json');
    const problems = pilotBuildProblems(JSON.parse(readFileSync(builtConfig, 'utf8')), {
      stockSummaryTrial,
    });
    if (problems.length) stop('the pilot build is wrong:\n- ' + problems.join('\n- '));
    console.log('Built config targets only the pilot.');

    const wrangler = (wranglerArgs, options = {}) =>
      run(
        process.execPath,
        [join(source, 'node_modules/wrangler/bin/wrangler.js'), ...wranglerArgs],
        {
          cwd: source,
          capture: true,
          ...options,
        },
      );

    step('Pilot database migrations (read-only)');
    const migrations = wrangler([
      'd1',
      'migrations',
      'list',
      'DB',
      '--remote',
      '--env',
      'pilot',
      '--config',
      'wrangler.jsonc',
    ]);
    if (!migrationsUpToDate(migrations.output))
      stop(
        'the pilot database has migrations to apply first. That is a separate, reviewed step:\n' +
          migrations.output,
      );
    console.log('No migrations to apply.');

    step('Current pilot version (read-only)');
    const status = JSON.parse(
      wrangler(['deployments', 'status', '--name', PILOT_WORKER, '--config', builtConfig, '--json'])
        .output,
    );
    const previous = status.versions?.length === 1 ? status.versions[0].version_id : null;
    console.log(
      `Serving ${previous ?? JSON.stringify(status.versions)} (${status.annotations?.['workers/message'] ?? 'no message'}).`,
    );

    step('Upload dry run');
    const dry = wrangler(['versions', 'upload', '--config', builtConfig, '--dry-run']);
    // What the version would get: its bindings and settings (secrets are kept as they are).
    console.log(
      dry.output
        .split('\n')
        .filter((line) => /env\.|Total Upload/.test(line))
        .join('\n'),
    );
    console.log('Dry run passed.');

    if (!deploy) {
      console.log(
        '\nDry run finished; nothing changed.' +
          (onMain && !ciIssues.length
            ? ` Release with: pnpm deploy:pilot --deploy${commitArg === 'origin/main' ? '' : ' --commit ' + commit}${stockSummaryTrial ? ' --stock-summary-trial' : ''}`
            : ' This commit can be released once it is on origin/main with green CI.'),
      );
    } else {
      if (!yes) {
        const prompt = createInterface({ input: process.stdin, output: process.stdout });
        const answer = await prompt.question(
          `\nType ${short} to release it to pilot.pantrack.app: `,
        );
        prompt.close();
        if (answer.trim() !== short) stop('not confirmed; nothing changed.');
      }
      step('Upload and deploy');
      const upload = wrangler([
        'versions',
        'upload',
        '--config',
        builtConfig,
        '--tag',
        short,
        '--message',
        `Pantrack pilot release ${commit} (Node ${wanted})`,
      ]);
      const version = uploadedVersion(upload.output);
      if (!version) stop('could not read the uploaded version ID:\n' + upload.output);
      console.log(`Uploaded version ${version}; it serves no traffic yet.`);
      wrangler([
        'versions',
        'deploy',
        `${version}@100`,
        '--name',
        PILOT_WORKER,
        '--config',
        builtConfig,
        '--yes',
        '--message',
        `Deploy Pantrack main ${short} to pilot`,
      ]);
      const after = JSON.parse(
        wrangler([
          'deployments',
          'status',
          '--name',
          PILOT_WORKER,
          '--config',
          builtConfig,
          '--json',
        ]).output,
      );
      if (
        JSON.stringify(after.versions) !==
        JSON.stringify([{ version_id: version, percentage: 100 }])
      )
        stop('Cloudflare does not show the new version at 100%: ' + JSON.stringify(after.versions));
      console.log(`\nReleased ${short} to pilot.pantrack.app as version ${version}.`);
      if (previous)
        console.log(
          `To roll back: npx wrangler versions deploy ${previous}@100 --name ${PILOT_WORKER} --yes`,
        );
    }
  }
}
