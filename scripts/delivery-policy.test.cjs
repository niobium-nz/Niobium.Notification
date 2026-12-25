const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { approvedHead, eligibleRun, testedRun, mergeEligibility, readiness, PIPELINE_FILES,
  REVIEWED_WORKFLOW_PATH, REVIEWED_WORKFLOW_SHA, REVIEWED_PIPELINE_BASE } = require('./delivery-policy.cjs');
const { contractsChanged } = require('./package-policy.cjs');
const trustedSha = 'a'.repeat(40);
const attemptUrl = (id=42,attempt=1) => `https://github.com/owner/repo/actions/runs/${id}/attempts/${attempt}`;
const run = { id: 42, run_attempt: 1, head_sha: 'head', event: 'push', head_branch: 'feature/test', status: 'completed', conclusion: 'success',
  head_repository: { full_name: 'owner/repo' }, path: '.github/workflows/azure-deploy.yml',
  updated_at: '2026-10-30T12:00:00Z', html_url: 'https://github.com/owner/repo/actions/runs/42' };

function fixture() {
  const state = {
    pr: { number: 7, state: 'open', draft: false, base: { ref: 'main' }, head: { sha: 'head', ref: 'feature/test', repo: { full_name: 'owner/repo' } }, user: { login: 'author' } },
    reviews: [{ id: 1, state: 'APPROVED', commit_id: 'head', user: { login: 'author' } }],
    runs: [{ ...run }],
    jobs: [{ name: 'Build and local tests', conclusion: 'success' },
      { name: 'Deploy test and run integration', conclusion: 'success', steps: [{ name: 'Run deployed integration tests', conclusion: 'success' }] },
      { name: 'Verify trusted deployed integration', conclusion: 'success',
        steps: [{ name: `Run trusted deployed integration tests at ${trustedSha}`, conclusion: 'success' }] }],
    comparison: { status: 'ahead' },
    created: [], statuses: [], attemptQueries: [], notices: [], contentReads: [], tamperedPath: null, missingTrustedPath: null,
    featureWorkflow: null, reviewedWorkflow: null, changedBaseline: null, stageReadError: null,
    activated: false, featureHelper: null,
  };
  const github = {
    paginate: async (method, args) => { if (method === 'runs') assert.equal(args.head_sha, 'head'); if(method === 'jobs') state.attemptQueries.push(args.attempt_number); return state[method]; },
    rest: {
      actions: { listWorkflowRuns: 'runs', listJobsForWorkflowRunAttempt: 'jobs' },
      pulls: { get: async () => ({ data: state.pr }), listReviews: 'reviews',
        create: async args => { state.created.push(args); throw new Error('Readiness must never create a PR.'); } },
      repos: {
        getBranch: async () => ({ data: { commit: { sha: trustedSha } } }),
        getContent: async args => {
          state.contentReads.push(args);
          assert.ok(['head', trustedSha].includes(args.ref));
          if (args.ref === trustedSha && args.path === state.missingTrustedPath) throw new Error('Missing trusted file');
          if (args.path === REVIEWED_WORKFLOW_PATH) {
            assert.equal(args.ref, trustedSha, 'A feature cannot provide its own staged approval.');
            if (state.stageReadError) throw state.stageReadError;
            if (!state.reviewedWorkflow) throw Object.assign(new Error('Missing staged file'), { status: 404 });
            return { data: state.reviewedWorkflow };
          }
          let sha = REVIEWED_PIPELINE_BASE[args.path];
          if (state.activated && args.path === PIPELINE_FILES[0]) sha = REVIEWED_WORKFLOW_SHA;
          if (args.path === state.changedBaseline) sha = 'new-main-pipeline';
          if (args.ref === 'head' && args.path === PIPELINE_FILES[0] && state.featureWorkflow) sha = state.featureWorkflow;
          if (args.ref === 'head' && args.path === state.tamperedPath) sha = 'no-op-pipeline';
          if (args.ref === 'head' && args.path === 'scripts/check-webhook-configuration.py' && state.featureHelper) {
            if (state.featureHelper.error) throw state.featureHelper.error;
            return { data: state.featureHelper };
          }
          return { data: { type: 'file', sha } };
        },
        compareCommits: async () => ({ data: state.comparison }), listCommitStatusesForRef:'statuses', createCommitStatus: async status => state.statuses.push({...status,creator:{id:41898282,login:'github-actions[bot]'}}),
      },
    },
  };
  return { state, github, pullNumber: 7, trustedSha,
    workflowRef: 'owner/repo/.github/workflows/pr-readiness.yml@refs/heads/main',
    context: { repo: { owner: 'owner', repo: 'repo' }, sha: trustedSha, ref: 'refs/heads/main', eventName: 'workflow_run', payload: { action: 'completed', workflow_run: { ...run } } },
    core: { notice: message => state.notices.push(message) } };
}

function activeRunFixture() {
  const input = fixture();
  input.context.payload.action = 'requested';
  return input;
}

function packageRepository(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'invoicing-package-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '--quiet'); git('config', 'user.name', 'Package test'); git('config', 'user.email', 'test@example.invalid');
  const write = (file, content = 'example\n') => {
    fs.mkdirSync(path.dirname(path.join(cwd, file)), { recursive: true });
    fs.writeFileSync(path.join(cwd, file), content);
  };
  const commit = () => { git('add', '.'); git('-c', 'core.hooksPath=/dev/null', 'commit', '--quiet', '--no-gpg-sign', '-m', 'Test tree'); return git('rev-parse', 'HEAD'); };
  write('README.md'); commit();
  return { cwd, git, write, commit };
}

test('package tree comparison includes additions, deletions and renames in either direction', t => {
  const repo = packageRepository(t);
  const contract = 'src/Niobium.Notification.Contracts/Invoice.cs';
  repo.write(contract); assert.equal(contractsChanged(repo.commit(), repo.cwd), true);
  repo.git('mv', contract, 'Invoice.cs'); assert.equal(contractsChanged(repo.commit(), repo.cwd), true);
  repo.git('mv', 'Invoice.cs', contract); assert.equal(contractsChanged(repo.commit(), repo.cwd), true);
  repo.git('rm', contract); assert.equal(contractsChanged(repo.commit(), repo.cwd), true);
});

test('unrelated tree changes do not publish Contracts', t => {
  const repo = packageRepository(t);
  repo.write('docs/product.md'); repo.write('src/Niobium.Notification.Contracts.Tests/InvoiceTests.cs');
  assert.equal(contractsChanged(repo.commit(), repo.cwd), false);
});

test('Contracts detection is complete beyond the 3000-file REST cap', t => {
  const repo = packageRepository(t);
  for (let i = 0; i < 3001; i++) repo.write(`docs/change-${i}.md`);
  repo.write('src/Niobium.Notification.Contracts/Invoice.cs');
  assert.equal(contractsChanged(repo.commit(), repo.cwd), true);
});

test('missing merge history and invalid revisions fail instead of skipping publication', t => {
  const repo = packageRepository(t);
  assert.throws(() => contractsChanged(repo.git('rev-parse', 'HEAD'), repo.cwd), /Cannot compare/);
  assert.throws(() => contractsChanged('b'.repeat(40), repo.cwd), /Cannot compare/);
  for (const value of [undefined, 'main', '--quiet']) assert.throws(() => contractsChanged(value, repo.cwd), /immutable merged commit/);
});

test('only a successful exact-repository feature run of the expected workflow qualifies', () => {
  assert.equal(eligibleRun(run, 'head', 'owner/repo'), true);
  for (const patch of [{ head_sha: 'old' }, { event: 'pull_request' }, { head_branch: 'main' }, { conclusion: 'skipped' },
    { head_repository: { full_name: 'fork/repo' } }, { path: '.github/workflows/forged.yml' }, { status: 'in_progress' }]) {
    assert.equal(eligibleRun({ ...run, ...patch }, 'head', 'owner/repo'), false);
  }
});

test('an early workflow-run event reports pending for absent or active verification without granting readiness or merge eligibility', async () => {
  for (const status of [null, 'queued', 'in_progress', 'waiting', 'pending', 'requested']) {
    const input = activeRunFixture();
    if (status === null) input.state.runs = [];
    else Object.assign(input.state.runs[0], { status, conclusion: null });
    await readiness(input);
    assert.deepEqual(input.state.statuses.map(result => result.state), ['pending']);
    assert.equal(input.state.statuses[0].context, 'Test deployment verified');
    assert.equal(input.state.statuses[0].sha, 'head');
    assert.match(input.state.notices[0], /has not completed/);
    assert.equal(input.state.contentReads.length, PIPELINE_FILES.length * 2);
    assert.equal(input.state.created.length, 0);
    await assert.rejects(mergeEligibility(input), /no successful authenticated/);
  }
});

test('new requested run not yet indexed cannot borrow an older successful run or be overwritten by delayed completion', async () => {
  const input=fixture(); input.context.payload={action:'requested',workflow_run:{...run,id:43}};
  await readiness(input);
  assert.equal(input.state.statuses.at(-1).state,'pending');
  assert.equal(input.state.statuses.at(-1).target_url,attemptUrl(43));
  assert.equal(input.state.contentReads.length,PIPELINE_FILES.length*2);
  input.context.payload={action:'completed',workflow_run:{...run}};
  await readiness(input); assert.equal(input.state.statuses.length,1);
  await assert.rejects(mergeEligibility(input),/no successful authenticated/);
  input.context.payload={action:'completed',workflow_run:{...run,id:43}};
  await assert.rejects(readiness(input),/no successful authenticated/);
  assert.equal(input.state.statuses.at(-1).state,'failure');
});

test('same run rerun attempt watermark blocks delayed older completion and pre-merge until new exact attempt passes', async () => {
  const input=fixture(); await readiness(input);
  input.context.payload={action:'in_progress',workflow_run:{...run,run_attempt:2}};
  await readiness(input); assert.equal(input.state.statuses.at(-1).target_url,attemptUrl(42,2));
  assert.equal(input.state.statuses.at(-1).state,'pending');
  input.context.payload={action:'completed',workflow_run:{...run}};
  await readiness(input); assert.equal(input.state.statuses.length,2);
  await assert.rejects(mergeEligibility(input),/no successful authenticated/);
  input.state.runs[0].run_attempt=2;
  input.context.payload={action:'completed',workflow_run:{...run,run_attempt:2}};
  await readiness(input); assert.equal(input.state.statuses.at(-1).state,'success');
  assert.equal(input.state.attemptQueries.at(-1),2);
  assert.equal((await mergeEligibility(input)).run.run_attempt,2);
});

test('only trusted Actions status records create a run-attempt watermark', async () => {
  const input=fixture(); input.state.statuses.push({context:'Test deployment verified',target_url:attemptUrl(99),creator:{id:1,login:'other'}});
  await readiness(input); assert.equal(input.state.statuses.at(-1).state,'success');
  assert.equal(input.state.statuses.at(-1).target_url,attemptUrl());
});

test('an unfinished latest run cannot borrow an older success and later completion replaces pending with verified success', async () => {
  const input = activeRunFixture(); Object.assign(input.state.runs[0], { status: 'in_progress', conclusion: null });
  input.state.runs.push({ ...run, id: 41, updated_at: '2026-10-29T12:00:00Z' });
  await readiness(input);
  assert.deepEqual(input.state.statuses.map(result => result.state), ['pending']);
  Object.assign(input.state.runs[0], { status: 'completed', conclusion: 'success' });
  input.context.payload = { action: 'completed', workflow_run: { ...run } };
  await readiness(input);
  assert.deepEqual(input.state.statuses.map(result => result.state), ['pending', 'success']);
  assert.equal(input.state.statuses[1].target_url, attemptUrl());
});

test('terminal or inconsistent feature outcomes remain failures on early workflow-run events even with an older success', async () => {
  for (const patch of ['failure', 'cancelled', 'skipped', 'action_required', 'timed_out'].map(conclusion => ({ conclusion }))
    .concat([{ status: 'completed', conclusion: null }, { status: 'unknown', conclusion: null },
      { status: 'in_progress', conclusion: 'success' }])) {
    const input = activeRunFixture(); Object.assign(input.state.runs[0], patch);
    input.state.runs.push({ ...run, id: 41, updated_at: '2026-10-29T12:00:00Z' });
    await assert.rejects(readiness(input), /no successful authenticated/);
    assert.deepEqual(input.state.statuses.map(result => result.state), ['failure']);
  }
});

test('completed workflow events never turn absent or unfinished evidence into pending', async () => {
  for (const absent of [false, true]) {
    const input = fixture();
    if (absent) input.state.runs = [];
    else Object.assign(input.state.runs[0], { status: 'in_progress', conclusion: null });
    await assert.rejects(readiness(input), /no successful authenticated/);
    assert.deepEqual(input.state.statuses.map(result => result.state), ['failure']);
  }
});

test('waiting does not conceal a changed pipeline, missing trust or an API failure', async () => {
  for (const absent of [false, true]) {
    for (const mutate of [
      ...PIPELINE_FILES.map(path => input => { input.state.tamperedPath = path; }),
      input => { input.state.missingTrustedPath = PIPELINE_FILES[0]; },
      ...[403, 429, 500].map(status => input => { input.github.rest.repos.getContent = async () => {
        throw Object.assign(new Error('Synthetic GitHub dependency failure'), { status });
      }; }),
    ]) {
      const input = activeRunFixture();
      if (absent) input.state.runs = [];
      else Object.assign(input.state.runs[0], { status: 'queued', conclusion: null });
      mutate(input);
      await assert.rejects(readiness(input));
      assert.deepEqual(input.state.statuses.map(result => result.state), ['failure']);
    }
  }
});

test('pending staged activation still authenticates the exact reviewed main definition', async () => {
  const input = activeRunFixture(); Object.assign(input.state.runs[0], { status: 'queued', conclusion: null });
  input.state.featureWorkflow = REVIEWED_WORKFLOW_SHA;
  input.state.reviewedWorkflow = { type: 'file', sha: REVIEWED_WORKFLOW_SHA };
  await readiness(input);
  assert.deepEqual(input.state.statuses.map(result => result.state), ['pending']);
  assert.deepEqual(input.state.contentReads.filter(read => read.path === REVIEWED_WORKFLOW_PATH),
    [{ owner: 'owner', repo: 'repo', path: REVIEWED_WORKFLOW_PATH, ref: trustedSha }]);
});

test('all trusted run observations serialize on the same head and PR events are not triggers', () => {
  const yaml = fs.readFileSync(path.join(__dirname, '../.github/workflows/pr-readiness.yml'), 'utf8');
  assert.doesNotMatch(yaml, /pull_request_target|pull_request:/);
  assert.match(yaml, /types: \[requested, in_progress, completed\]/);
  assert.match(yaml, /group: readiness-\$\{\{ github.event.workflow_run.head_sha \}\}/);
  assert.match(yaml, /cancel-in-progress: false/);
  assert.match(yaml, /queue: max/);
});

test('delayed events from an older run cannot overwrite a newer verification', async () => {
  const input=fixture(); input.state.runs.push({...run,id:43,status:'in_progress',conclusion:null});
  await readiness(input);
  assert.equal(input.state.statuses.length,0);
  assert.match(input.state.notices[0],/newer feature verification/);
  await assert.rejects(mergeEligibility(input), /no successful authenticated/);
  input.context.payload={action:'in_progress',workflow_run:{...run,id:43}};
  await readiness(input);
  assert.equal(input.state.statuses.at(-1).state,'pending');
  input.state.runs[1].status='completed'; input.state.runs[1].conclusion='success';
  input.context.payload.action='completed'; await readiness(input);
  assert.equal(input.state.statuses.at(-1).state,'success');
  input.context.payload={action:'completed',workflow_run:{...run,id:42}};
  await readiness(input); assert.equal(input.state.statuses.length,2);
});

test('one permitted approval suffices, with no restriction on the PR author', () => {
  const approval = fixture().state.reviews[0];
  assert.equal(approvedHead([approval], 'head'), true);
  assert.equal(approvedHead([{ ...approval, user: { login: 'other' } }], 'head'), true);
  assert.equal(approvedHead([approval], 'new-head'), false);
  assert.equal(approvedHead([approval, { ...approval, id: 2, state: 'DISMISSED' }], 'head'), false);
  assert.equal(approvedHead([approval, { ...approval, id: 2, state: 'CHANGES_REQUESTED', user: { login: 'other' } }], 'head'), false);
  assert.equal(approvedHead([approval, { ...approval, id: 2, state: 'COMMENTED' }], 'head'), true);
});

test('green job names cannot authenticate a modified workflow or pipeline helper', async () => {
  for (const path of PIPELINE_FILES) {
    const input = fixture(); input.state.tamperedPath = path;
    await assert.rejects(readiness(input), /Untrusted pipeline definition/);
    assert.equal(input.state.statuses.at(-1).state, 'failure');
    assert.equal(input.state.created.length, 0);
  }
});

test('a missing trusted file fails closed without bootstrapping from feature code', async () => {
  const input = fixture(); input.state.missingTrustedPath = PIPELINE_FILES[0];
  await assert.rejects(readiness(input), /Missing trusted file/);
  assert.deepEqual(input.state.statuses.map(status => status.state), ['failure']);
  assert.equal(input.state.created.length, 0);
});

test('pipeline proof pins both API reads to exact immutable commits', async () => {
  const input = fixture(); await readiness(input);
  assert.equal(input.state.contentReads.length, PIPELINE_FILES.length * 2);
  assert.ok(input.state.contentReads.every(read => ['head', trustedSha].includes(read.ref)));
});

test('an exact staged workflow on immutable main permits only its bound pipeline revision', async () => {
  const input = fixture(); input.state.featureWorkflow = REVIEWED_WORKFLOW_SHA;
  input.state.reviewedWorkflow = { type: 'file', sha: REVIEWED_WORKFLOW_SHA };
  await readiness(input);
  assert.equal(input.state.statuses.at(-1).state, 'success');
  assert.deepEqual(input.state.contentReads.filter(read => read.path === REVIEWED_WORKFLOW_PATH),
    [{ owner: 'owner', repo: 'repo', path: REVIEWED_WORKFLOW_PATH, ref: trustedSha }]);
  assert.equal(input.state.created.length, 0);
});

test('staged approval cannot authorize any other workflow or helper revision', async () => {
  for (const path of PIPELINE_FILES) {
    const input = fixture(); input.state.featureWorkflow = REVIEWED_WORKFLOW_SHA;
    input.state.reviewedWorkflow = { type: 'file', sha: REVIEWED_WORKFLOW_SHA };
    input.state.tamperedPath = path;
    await assert.rejects(readiness(input), /Untrusted pipeline definition/);
    assert.equal(input.state.statuses.at(-1).state, 'failure');
  }
});

test('the preflight cannot be replaced or removed during activation or after the workflow reaches main', async () => {
  for (const activated of [false, true]) {
    const valid = fixture(); valid.state.activated = activated;
    valid.state.featureWorkflow = REVIEWED_WORKFLOW_SHA;
    valid.state.reviewedWorkflow = { type: 'file', sha: REVIEWED_WORKFLOW_SHA };
    await readiness(valid);
    assert.equal(valid.state.statuses.at(-1).state, 'success');
    assert.ok(valid.state.contentReads.some(read => read.path === 'scripts/check-webhook-configuration.py' && read.ref === 'head'));
    for (const featureHelper of [{ type: 'file', sha: 'no-op-preflight' }, { type: 'file' },
      { type: 'symlink', sha: REVIEWED_PIPELINE_BASE['scripts/check-webhook-configuration.py'] },
      { error: Object.assign(new Error('Missing feature preflight'), { status: 404 }) }]) {
      const input = fixture(); input.state.activated = activated;
      input.state.featureWorkflow = REVIEWED_WORKFLOW_SHA;
      input.state.reviewedWorkflow = { type: 'file', sha: REVIEWED_WORKFLOW_SHA };
      input.state.featureHelper = featureHelper;
      await assert.rejects(readiness(input), /Untrusted pipeline definition|Missing feature preflight/);
      assert.deepEqual(input.state.statuses.map(status => status.state), ['failure']);
    }
  }
});

test('changing any predecessor pipeline blob expires the staged approval even if the feature matches its new helper', async () => {
  for (const path of PIPELINE_FILES) {
    const input = fixture(); input.state.featureWorkflow = REVIEWED_WORKFLOW_SHA;
    input.state.reviewedWorkflow = { type: 'file', sha: REVIEWED_WORKFLOW_SHA };
    input.state.changedBaseline = path;
    await assert.rejects(readiness(input), /Untrusted pipeline definition/);
    assert.equal(input.state.statuses.at(-1).state, 'failure');
    assert.ok(!input.state.contentReads.some(read => read.path === REVIEWED_WORKFLOW_PATH));
  }
});

test('missing, wrong or non-file staged evidence fails closed', async () => {
  for (const reviewedWorkflow of [null, { type: 'file', sha: 'different' }, { type: 'file' },
    { type: 'symlink', sha: REVIEWED_WORKFLOW_SHA }, { type: 'dir', sha: REVIEWED_WORKFLOW_SHA }]) {
    const input = fixture(); input.state.featureWorkflow = REVIEWED_WORKFLOW_SHA;
    input.state.reviewedWorkflow = reviewedWorkflow;
    await assert.rejects(readiness(input), /Untrusted pipeline definition/);
    assert.deepEqual(input.state.statuses.map(status => status.state), ['failure']);
  }
});

test('staged evidence permission and platform errors propagate without publishing success', async () => {
  for (const status of [403, 429, 500]) {
    const input = fixture(); input.state.featureWorkflow = REVIEWED_WORKFLOW_SHA;
    input.state.stageReadError = Object.assign(new Error('Synthetic GitHub dependency failure'), { status });
    await assert.rejects(readiness(input), /Synthetic GitHub dependency failure/);
    assert.deepEqual(input.state.statuses.map(result => result.state), ['failure']);
  }
});

test('a staged pipeline still requires all successful jobs, deployed steps and the exact trusted main harness', async () => {
  for (const mutate of [s => { s.jobs[0].conclusion = 'failure'; }, s => { s.jobs[1].steps[0].conclusion = 'skipped'; },
    s => { s.jobs.pop(); }, s => { s.jobs[2].steps[0].name = 'Run trusted deployed integration tests at feature'; }]) {
    const input = fixture(); input.state.featureWorkflow = REVIEWED_WORKFLOW_SHA;
    input.state.reviewedWorkflow = { type: 'file', sha: REVIEWED_WORKFLOW_SHA };
    mutate(input.state);
    await assert.rejects(readiness(input), /no successful authenticated/);
    assert.equal(input.state.statuses.at(-1).state, 'failure');
  }
});

test('the reviewed data file matches its actual Git blob identity and the predecessor pins every protected path', () => {
  const { createHash } = require('node:crypto');
  const root = path.resolve(__dirname, '..');
  const blob = file => {
    const content = fs.readFileSync(path.join(root, file));
    return createHash('sha1').update(`blob ${content.length}\0`).update(content).digest('hex');
  };
  assert.equal(blob(REVIEWED_WORKFLOW_PATH), REVIEWED_WORKFLOW_SHA);
  const preflight = 'scripts/check-webhook-configuration.py';
  assert.ok(PIPELINE_FILES.includes(preflight));
  assert.equal(blob(preflight), REVIEWED_PIPELINE_BASE[preflight]);
  const staged = fs.readFileSync(path.join(root, REVIEWED_WORKFLOW_PATH), 'utf8');
  assert.equal(staged.split(`python -I ${preflight}`).length - 1, 2);
  assert.deepEqual(Object.keys(REVIEWED_PIPELINE_BASE).sort(), [...PIPELINE_FILES].sort());
  for (const sha of Object.values(REVIEWED_PIPELINE_BASE)) assert.match(sha, /^[0-9a-f]{40}$/);
  assert.ok(!REVIEWED_WORKFLOW_PATH.startsWith('.github/workflows/'));
});

test('feature contexts cannot invoke privileged repository writes', async () => {
  for (const mutate of [x => { x.context.eventName = 'push'; }, x => { x.context.ref = 'refs/heads/feature/test'; },
    x => { x.workflowRef = 'owner/repo/.github/workflows/pr-readiness.yml@refs/heads/feature/test'; },
    x => { x.context.sha = 'head'; }, x => { x.trustedSha = 'main'; }]) {
    const input = fixture(); mutate(input);
    await assert.rejects(readiness(input), /Repository writes require/);
    assert.equal(input.state.statuses.length, 0); assert.equal(input.state.created.length, 0);
  }
});

test('skipped deployed tests and failed required jobs cannot qualify', async () => {
  const skipped = fixture(); skipped.state.jobs[1].steps[0].conclusion = 'skipped';
  await assert.rejects(testedRun(skipped.github, 'owner', 'repo', 'head', trustedSha));
  for (const job of [0, 1, 2]) for (const conclusion of ['failure', 'cancelled', 'skipped', null]) {
    const input = fixture(); input.state.jobs[job].conclusion = conclusion;
    await assert.rejects(testedRun(input.github, 'owner', 'repo', 'head', trustedSha));
  }
});

test('green candidate tests cannot substitute for the trusted main harness', async () => {
  for (const mutate of [s => { s.jobs.pop(); }, s => { s.jobs[2].steps = []; },
    s => { s.jobs[2].steps[0].conclusion = 'skipped'; },
    s => { s.jobs[2].steps[0].name = 'Run trusted deployed integration tests at feature'; },
    s => { s.jobs[2].steps[0].name = `Run trusted deployed integration tests at ${'b'.repeat(40)}`; }]) {
    const input = fixture(); mutate(input.state);
    await assert.rejects(readiness(input), /no successful authenticated/);
    assert.deepEqual(input.state.statuses.map(status => status.state), ['failure']);
    assert.equal(input.state.created.length, 0);
  }
});

test('a failed triggering run cannot reuse an older successful run for the same head', async () => {
  const input = fixture(); input.state.runs[0].conclusion = 'failure';
  input.state.runs.push({ ...run, id: 41, updated_at: '2026-10-29T12:00:00Z' });
  await assert.rejects(readiness(input));
  assert.equal(input.state.statuses.at(-1).state, 'failure');
  await assert.rejects(testedRun(input.github, 'owner', 'repo', 'head', trustedSha));
});

test('pre-merge validation accepts an approved, authenticated current head', async () => {
  assert.equal((await mergeEligibility(fixture())).run.id, 42);
});

test('pre-merge validation rejects stale approval, missing proof, and a newer main', async () => {
  for (const mutate of [s => { s.reviews[0].commit_id = 'old'; }, s => { s.runs = []; }, s => { s.comparison.status = 'diverged'; }]) {
    const input = fixture(); mutate(input.state); await assert.rejects(mergeEligibility(input));
  }
});

test('pre-merge validation rejects closed, draft, foreign, and wrong-base PRs', async () => {
  for (const mutate of [s => { s.pr.state = 'closed'; }, s => { s.pr.draft = true; }, s => { s.pr.head.repo.full_name = 'fork/repo'; }, s => { s.pr.base.ref = 'other'; }]) {
    const input = fixture(); mutate(input.state); await assert.rejects(mergeEligibility(input));
  }
});

test('successful workflow completion publishes verification without creating a PR', async () => {
  const input = fixture(); await readiness(input);
  assert.equal(input.state.created.length, 0);
  assert.equal(input.state.statuses.length, 1);
  assert.equal(input.state.statuses[0].state, 'success');
  assert.equal(input.state.statuses[0].target_url, attemptUrl());
  assert.equal(input.state.statuses[0].sha, 'head'); assert.equal(input.state.statuses[0].context, 'Test deployment verified');
});

test('workflow verification works with no pull-request or branch-management API access', async () => {
  const input = fixture(); delete input.github.rest.pulls;
  await readiness(input);
  assert.equal(input.state.statuses[0].state, 'success');
  assert.equal(input.state.created.length, 0);
});

test('PR and unsupported workflow events cannot invoke the privileged readiness controller', async () => {
  for (const eventName of ['pull_request_target','pull_request','push']) {
    const input=fixture(); input.context.eventName=eventName;
    await assert.rejects(readiness(input), /Repository writes require/);
    assert.equal(input.state.statuses.length,0);
  }
  const input=fixture(); input.context.payload.action='unknown';
  await assert.rejects(readiness(input), /unsupported action/);
  assert.equal(input.state.statuses.length,0);
});

test('untrusted repository and non-feature events cannot mint status', async () => {
  for (const payload of [
    { workflow_run: { ...run, head_repository: { full_name: 'fork/repo' } } },
    { workflow_run: { ...run, event: 'pull_request' } },
    { workflow_run: { ...run, head_branch: 'main' } },
    { pull_request: { head: { repo: { full_name: 'fork/repo' } } } },
  ]) {
    const input = fixture(); input.context.payload = {action:'completed',...payload}; await readiness(input);
    assert.equal(input.state.statuses.length, 0); assert.equal(input.state.created.length, 0);
  }
});
