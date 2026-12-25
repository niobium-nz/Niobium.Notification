# Delivery and operations

The owner approved applying Niobium.Invoicing's delivery safeguards to this dependency in Q28 #5. Workflows and external repository configuration must both enforce the policy.

## Sequence

1. Implement and validate a feature branch based on current `main`. Slash-containing names and documentation changes also trigger verification.
2. `Azure Deployment` runs Release build, application tests, coverage, Node policy tests and Python tooling tests. Coverage must be at least 90% combined and 80% per authored application module. Preserve package versions unless their upgrade is authorized.
3. Deploy the exact feature SHA to the existing `test` environment and run the candidate harness. On a fresh runner, resolve immutable current main, check out only that commit and run its deployed harness against the same feature SHA. The workflow-wide test concurrency group protects both suites from another feature deployment; `queue: max` and `cancel-in-progress: false` preserve pending work.
4. Verify the terminal result and artifacts for this head. A prior green commit, skipped suite or running job is not success. The trusted main listener authenticates pipeline Git blobs and the exact main-harness step before publishing `Test deployment verified`; feature code cannot publish that status or create PRs.
5. After success the branch author creates/reuses the PR and requests the designated reviewer. Codex uses `niobium-nz` for implementation and requests `5he11`. On 2026-11-06 (Pacific/Auckland), the owner approved native automatic review, superseding the earlier manual-only choice. Verify its external configuration and current-head execution separately, resolve feedback and obtain a valid formal approval of the current head. The implementation agent must explicitly invoke the independent `pr_approver` agent using [the formal handoff](pr-approval-handoff.md), verify its recorded current-head decision, and continue through fixes and delivery. It must not submit its own verdict or direct a rubber stamp. A reviewer request or completed native review is not a reason to stop the goal.
6. With all rules satisfied and main up to date, verify the proposed squash tree equals the tested tree, then merge through the GitHub connector with the expected head SHA. No direct pushes to main or bypasses.
7. The merged-PR event immediately deploys the actual merge SHA to production and runs read-only verification. There is no independent production gate. Stay active until production and package workflows finish; investigate any failure immediately and fix through the same process.

| Trigger | Effect |
| --- | --- |
| Feature push | Build, coverage, test deployment, candidate and trusted integration |
| Feature workflow requested, in progress or completed | Main-owned readiness status for the exact authenticated feature run |
| PR opened or updated | Native review, designated reviewer and author feedback handling; no privileged PR event |
| PR closed with `merged: true` into main | Production deployment, read-only check, conditional Contracts publication |
| Closed unmerged PR | No production deployment or publication |
| Direct main push | Prohibited by required protection; not a deployment trigger |

Package publication compares the actual merge commit's Contracts tree with its first parent. Missing history fails. Unchanged Contracts skips restore/build/NuGet login/publication. Feature packages are no longer published. Production and package concurrency queues retain pending runs.

GitHub's [public-repository default event policy blocks `pull_request_target`](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target#default-policy-for-pull_request_target).
The redundant PR-open listener failed at startup in
[51805908868](https://github.com/niobium-nz/Niobium.Notification/actions/runs/51805908868),
while the trusted workflow-run controller independently certified the exact feature.
Keep GitHub's protective policy in effect. Only trusted `workflow_run` requested,
in-progress and completed observations now invoke the immutable-main controller.
It authenticates the existing pipeline, re-reads the exact feature run, reports
`Test deployment verified` as **pending** for unfinished verification, and reports
success only after actual terminal required jobs and trusted harness. Missing or
unverified completed evidence, terminal failure, pipeline/API errors remain failure;
merge-time validation never accepts pending or borrows an older success. Each trusted status links its exact run and attempt; the controller reads the highest trusted Actions status watermark to prevent delayed older completions from overwriting pending even when GitHub's run-list index lags. The pre-merge check rejects an indexed run older than that watermark. Verification reads jobs for the exact attempt, so a partial rerun that lacks any required jobs must be rerun in full. Observations of one SHA run serially without cancellation. No feature code or artifact is executed by
this privileged controller; the status and repository protection remain unchanged.

## Automatic review authorization and activation

The owner approved automatic review on 2026-11-06 (Pacific/Auckland). The intended
repository settings match those already recorded for Invoicing:

| Setting | Code review | Security review |
| --- | --- | --- |
| Automatic review | Enabled | Enabled |
| Review | All PRs | All PRs |
| Trigger | On every push | Whenever code review runs |

These settings belong to [Codex Code review settings](https://chatgpt.com/settings/code-review),
not a repository workflow. The connector cannot inspect/change the settings, and
saving repository documentation does not enable the native service.

The owner has since confirmed that automatic review is enabled on all PRs and
every push. Continue the authorized PR/test deployment process without requesting
that configuration again. A completed receipt for each actual head is still
required evidence, and formal current-head approval remains a separate merge rule.

On 2026-11-07, PR #2's native summary recorded completed code and security reviews
for `eea196e` after the draft was marked ready, and for `3933e1c` and `9132976` after
new commits. The [review of 9132976](https://github.com/niobium-nz/Niobium.Notification/pull/2#pullrequestreview-5810246112)
identified the stale README policy corrected in this follow-up. These receipts
establish execution for those heads; they do not certify every external setting
or approve the implementation.

Verify an automatic receipt for each new head and read all findings. A reviewer
assignment or a manual `@codex review` request does not prove automatic execution;
a bot comment or reaction does not supply formal GitHub approval. Invoke the separate
`pr_approver` agent under [the versioned handoff](pr-approval-handoff.md); it makes
its own formal decision while the implementation agent retains delivery ownership. On 2026-11-07, the owner requested
successful test deployment and PR readiness for B02. That request supersedes the
earlier draft-only restriction for feature validation; use the ordinary test
pipeline and verify its terminal result before reporting the PR ready.

## Required repository administration and installation

The receipt workflow projects a webhook signing bundle from each environment's
GitHub secret to its Key Vault. See [provider receipt setup](provider-delivery-receipts.md#required-environment-configuration).
Operator access continues through the manual process. The approved
[operator identity setup](operator-recovery-setup.md) applies when that separate
feature resumes.

Source changes cannot configure repository permissions/rules. The inspected baseline `989b7c4b36154c5da2cdd3391ec297e1f453ea14` had unprotected main, no rulesets and read-only access for `5he11`. On 2026-11-06, the owner granted `5he11` Write access and the connector verified it; main still had no protection. Recheck current settings before acting.

Normal protection requires PR-only main updates, one approval, dismissal of stale approvals, resolved threads, up-to-date main, required successful `test` deployment, squash-only merges and the GitHub Actions `Test deployment verified` status, with no bypass actors. `5he11` needs permission for an approval to satisfy protection. Disable Actions permission to create/approve PRs. Native code/security review is authorized and has executed on the heads recorded above. Verify external settings and the receipt for the actual head separately; automatic review does not replace formal approval.

The listener and reviewed harness are now present on main at
`4a93385be1b09a9d97d0c2384e1085f254c7d84c` from PR #1. The earlier installation gap
is historical; ordinary feature work uses that installed protection. During first
installation, a missing main harness caused the trusted step to skip, which could
not certify the candidate. Future changes to protected pipeline definitions still
need a concrete reviewed activation decision when they cannot be authenticated
against current main. A skipped trusted step is never a successful verification.
Do not infer an exception from an earlier installation or fabricate status.

### Reviewed workflow activation

The readiness controller accepts the active pipeline's exact main blobs. For the
concrete receipt workflow revision, it also supports one exact definition staged
as [review material](../.github/reviewed-pipelines/README.md) on immutable main.
That definition is outside `.github/workflows`, so staging it does not activate
its deployment jobs or consume new environment settings.

First deliver the staged workflow and its controller pins as an ordinary feature
using the unchanged active pipeline. Require successful feature/storage/candidate/
trusted integration, native review, genuine independent current-head approval and
a protected merge. The review includes the complete proposed workflow and its
diff from the pinned predecessor. No administration bypass or fabricated status
is needed for this main-owned activation record.

Then update the implementation branch from that main and use the exact reviewed
workflow. The controller requires all other protected files to match main, all
five predecessor blobs to match the reviewed tuple, and the feature workflow to
match both its pinned target SHA and the staged file's Git blob on immutable main.
The reviewed webhook preflight is added to main with its tests before activation,
and remains part of exact-main comparison after activation. The staged workflow
runs it in Python isolated mode to prevent feature-local import substitution.
A missing file, different helper, expired predecessor or metadata error fails
closed. Feature files cannot approve themselves. A later change to any predecessor
blob expires the staged authorization, preventing an old approval from authorizing
a downgrade after the active pipeline evolves.

The implementation still needs its own exact-head successful build, storage tests,
actual test deployment, candidate tests and the immutable-main trusted harness.
Approval of staging is not approval of that application PR. Native review,
independent approval, protected merge and terminal production/package verification
remain required. The receipt candidate requires provider webhook signing configuration. The
operator feature is deferred and has its own future workflow activation.

The connector cannot administer rulesets, Actions settings, environment configuration
or collaborator roles. Prepare concrete changes and candidate evidence before
requesting any necessary installation decision; verify current rules separately.

## Real test integration

Required GitHub `test` environment configuration in `niobium-nz/Niobium.Notification`:

| Name | Kind | Consumer |
| --- | --- | --- |
| `TEST_NOTIFICATION_RECIPIENT` | Secret | One owner-authorized mailbox; runner-only fixture destination |
| `TEST_NOTIFICATION_SENDER` | Variable | Explicitly approved sender address allowed by the existing test provider; runner-only `From` for the owned generic template |
| Existing Azure OIDC IDs, resource group and deployment settings | Existing secrets/variables | Same environment resources and runtime settings as baseline |

Notification owns these generic service-test fixtures independently of its consumers. It needs no Invoicing variable, biller ID, invoice record, token or existing `Invoice` template. Consumer-specific end-to-end tests belong in the consumer repository, where they exercise Notification through its established public contract. The earlier request to copy `TEST_INVOICE_BILLER` into this repository is withdrawn.

All three workflow projections (preflight, candidate and trusted suites) map `vars.TEST_NOTIFICATION_SENDER` and `secrets.TEST_NOTIFICATION_RECIPIENT` to the corresponding runner inputs. The owner confirmed both settings on 2026-11-06; do not ask for a duplicate sender secret. They are runner-only inputs, not Function App settings. GitHub environment settings are repository scoped; any use of an already approved mailbox here is an explicit generic Notification fixture configuration, not inheritance of an Invoicing dependency. Do not choose a sender or recipient from an arbitrary existing template, invent a provider-permitted sender, or print addresses from test code. The sender is non-secret configuration and can appear in GitHub step metadata; the recipient remains masked, and reports contain only fixed diagnostics. The connector cannot administer these settings. A missing approved generic fixture must fail before resource access.

`scripts/test-resources.py` uses the workflow's Azure identity to read the existing test Function App's ARM hostname and data-account key. It validates application/environment, masks the key and exports runner-only test settings. It creates no key, app setting, table, queue or Azure resource and never runs in production.

The candidate and trusted harnesses each perform six checks:

- Exact deployed commit and readiness through `GET /health`.
- A request for an owned template without its blob must fail, proving the host reads the fixture rather than silently skipping it.
- A unique marked template and blob in existing `Template`/`templates` resources route a generic synthetic deployment-verification notification only to `TEST_NOTIFICATION_RECIPIENT`. `POST /ContactUs` must await the real Notification flow/provider and return 201. Test captcha remains disabled by the existing test configuration.
- Sending must leave the template ETag unchanged.
- Invalid input must be rejected before another send.
- Cleanup must verify ownership and use conditional ETags before deleting only this run's records/blob.

The harness never reads a pre-existing consumer template. Its sender and recipient come only from the explicit service-test settings; the tenant UUID is unique to this run. The fixture uses an isolated template partition and the existing HTTP entry point to observe the real provider result synchronously. No separate sink, provider stub or Azure stack is introduced. A configuration-only preflight checks the required sender and recipient before cloud login/provisioning. Missing configuration is failure, not skip. A POST with an unknown outcome is never retried by the harness. Cleanup reconciles attempted writes, including lost responses; if ownership or outcome cannot be established it fails without deleting unowned data. Resolve any reported test-fixture cleanup failure before claiming completion.

These synchronous checks demonstrate provider submission on the contact-form path.
The additional live recovery fixture below verifies B02 separately. Neither path
proves recipient mail-server delivery. The old `src/Niobium.Notification.IntegrationTests/test/`
scripts are not invoked because their fallback recipients are not scoped to this authorization.

### Live durable recovery fixture

`scripts/live-recovery.py` builds and runs the separate .NET 10
`Niobium.Notification.Deployment.Tests` executable from the checked-out harness.
It runs only in test, through `scripts/deployed-integration.py`, while that run's
owned generic template exists. The current immutable-main harness remains the
readiness authority; new candidate checks become trusted only after reviewed merge.

The build, credential reads, health checks, fixture setup, live recovery and telemetry
polling share one ten-minute work budget. Child processes, HTTP calls, CLI calls
and sleeps use the remaining time. A fixed ninety-second cleanup reserve follows
that deadline; entering another phase cannot extend it. This leaves time within
the workflow's fifteen-minute integration step to write the final report. Budget
exhaustion fails verification and still attempts ownership-checked cleanup.
The executable writes partial diagnostic checkpoints before external effects and
after proved checks, so interruption retains its synthetic fixture identity and
last stage without reporting incomplete work as success.

The trusted job's current Ubuntu 26.04 runner image includes .NET 10 SDKs
(image `20261111.196.1`, SDKs 10.0.115/204/303/404). The executable targets .NET 10;
its preparation build fails before fixture creation if that SDK is unavailable.
This is a runner-image dependency, not an additional trusted setup step or a
change to the readiness controller's protected pipeline definition.

The live fixture preparation uses the existing test runner identity to read the
queue-scoped `notifycommand-2` (Send) and `notifycommand-8` (Listen) keys. It keeps
them only in the child environment, captures all child/CLI output and never logs
credential responses. It does not use a namespace root key, create/rotate keys,
export to `GITHUB_ENV` or change runtime settings. The protected credential-bootstrap
helper and pipeline definition remain unchanged. The executable checks
the exact test account, namespace, host, expected commit and template ownership
before enqueueing. It sends only to `TEST_NOTIFICATION_RECIPIENT`. Provider
credentials and production resources never enter this fixture.

The five additional report checks establish:

- The deployed queue consumer accepts the owned notification and records a provider ID.
- A scheduled wake for that exact operation already exists in the real broker.
- A conditional write restores only the owned row to its pre-outcome state, retaining
  its keys, fingerprint, frozen reference, first-submission time and attempt count.
- The previously scheduled wake recovers the operation in another deployed invocation,
  with an increased attempt count and the same provider ID.
- The frozen blob bytes, payload reference, fingerprint and initial provider-window
  boundary remain unchanged.

This deliberately simulates a lost outcome write after observing acceptance; it
does not kill a host or claim to reproduce an actual platform crash. Only the test
executable can restore that snapshot, using the original row's ETag. The recovery
case sends one command and relies on the scheduled broker wake. It peeks at queue
metadata to identify the owned scheduled operation before inspecting its body.

The existing CI test project references the executable and runs its actual fault
helper against strict SDK doubles. It verifies owned conditional restoration,
unrelated-row and changed-template rejection, missing evidence, stale ETags,
unknown write responses, changed readback and bounded peek-only wake discovery.
These local safeguards complement the live report; they do not replace it.

The recovery verifier independently accepts persisted submission versions 2 and 3.
Version 2 must have no receipt metadata. Version 3 must retain the owned command's
operation/channel and a nonempty opaque receipt proof. The first owned observation
binds the version and proof; every later poll and post-write read must preserve
them, including recovery in a distinct deployed invocation. The fixture copies all
columns when restoring the lost outcome and uses the observed ETag. It rejects
unknown versions, missing metadata and changes or downgrades instead of rewriting
the row into the verifier's application-model version. The proof's representation
remains private to the model, and neither proof nor payload enters the report.

The receipt candidate requires a real Delivered receipt in Published state for
this run's owned send. The existing immutable-main harness independently checks
durable recovery and preserved correlation. Its own checks remain the readiness
authority. See [receipt evidence](provider-delivery-receipts.md#verification-and-limits).

The parent harness conditionally cleans its owned template and template blob.
The real durable submission row and frozen payload remain as suppression and
recovery evidence, including after failure. Deleting them while a late wake exists
could create a new submission. Reports record the synthetic tenant and operation
for investigation, but no address, provider ID, credential or payload. This is
intentional durable evidence retention, not a claim that all queue state was drained.
Inspect the report's fixed failure stage and diagnostic before any retry.

## Production verification

Only `scripts/read-only-deployment.py` runs after production deployment. It permits same-origin `GET /health`, rejects other methods/routes and redirects, limits the response size and checks the actual merge SHA. No template, subscription or queue credentials enter this client. `GET /Unsubscribe` is side-effecting and forbidden. It reports sanitized status and commit, never response bodies or secrets.

`/health` returns compiled metadata, not complete dependency health. Provider receipts and storage recovery remain unverified by this production check. Check the report commit and success plus the package workflow's actual merge checkout before reporting delivery complete.

## Provisioning and credentials

Keep Bicep environment agnostic. `infra/main.bicep` owns application resources and passes their environment-specific settings to the generic Function App module. `infra/function-app.bicep` owns host resources and combines caller settings with internal host settings. Resource-name defaults belong in the parameter file rather than resource declarations.

### Resource-name configuration

`main.bicep` accepts comma-separated `serviceBusQueueNames` and `storageTableNames`.
It converts each nonempty input to the resource list; it contains no service queue
or table names. `main.bicepparam` owns the application defaults and reads deployment
environment variables, using the same pattern for queues and tables:

| Parameter | Runner variable | Default |
| --- | --- | --- |
| `serviceBusQueueNames` | `SERVICE_BUS_QUEUE_NAMES` | `subscribecommand,notifycommand,subscribedevent,capturenotificationreceiptcommand,notificationdeliveryevent` |
| `storageTableNames` | `STORAGE_TABLE_NAMES` | `Subscription,Template,NotificationSubmission,NotificationReceipt` |

`notificationDeliveryRoutes` adds named receipt queues to the service-owned queue
list and passes those routes to the Function App. Declare these destinations in
`main.bicepparam` by environment. The test fixture route is isolated to the test
namespace. See [receipt consumer routing](provider-delivery-receipts.md#consumer-contract).

The table list includes historical service-owned tables as well as the new inbox.
Table names use singular PascalCase entity names: the Niobium repository defaults
to `typeof(TEntity).Name`. `NotificationSubmission` therefore matches its persisted
entity just as `Subscription` and `Template` do. A provisioning override does not
rename a table or change the runtime repository mapping. Keep every required table
in an override, comma-separated without surrounding spaces. An explicit empty
string produces an empty provisioning list; an absent variable uses the default.

Current workflows use the parameter defaults. A local deployment or a workflow
may supply `STORAGE_TABLE_NAMES`. GitHub environment variables are not automatically
runner environment variables: when adding a GitHub override, explicitly project
it in the deployment job's `env`, for example:

```yaml
env:
  STORAGE_TABLE_NAMES: ${{ vars.STORAGE_TABLE_NAMES || 'Subscription,Template,NotificationSubmission,NotificationReceipt' }}
```

The fallback matters because an undefined GitHub variable expands to an empty
string, and `readEnvironmentVariable` uses its default only when the runner variable
is absent. Keep defaults in step with the parameter file when adding a projection.
These are infrastructure inputs, not `APPSETTING_` host settings. The application
settings hook must preserve the resource-name parameter bindings. No generic host
module or environment-specific Bicep branch is needed for a new table or queue.

The workflow explicitly projects GitHub settings into runner `env`. `SetAppSettings.ps1` turns ordinary `APPSETTING_` entries into environment references in generated `appSettings`; `APPSETTING_KV_` entries carry only the setting name and an empty placeholder. The reusable module converts them to Key Vault references. `SetKeyVaultSecrets.ps1` reads actual values from runner environment, writes the existing vault, then refreshes Function App references after all writes succeed. `ClearAppSettings.ps1` restores the original parameter file. The hook behavior matches the already reviewed Invoicing correction and does not introduce an environment-specific module path.

The runner's `TEST_STORAGE_KEY` is used only for owned integration fixtures. Runtime Table/Blob access retains existing identity configuration; Resend uses existing runtime provider secrets. Do not publish credential values, mailbox values or provider responses in source, logs, reports or review comments.

## Automatic local storage verification

The [Storage integration workflow](../.github/workflows/storage-integration.yml)
runs on every feature push, including documentation-only changes. Before creating
a PR or merging, verify its terminal result and uploaded TRX on the current head
alongside `Azure Deployment`. Its read-only repository token has no Azure identity,
environment secrets or readiness-status permission. The existing immutable-main
controller continues to certify deployed integration independently; this additional
workflow does not change that trust boundary or repository protection settings.

The job builds the separately invoked `Niobium.Notification.Storage.Tests` project
and uses Azurite 3.37.0 with .NET 10 and Node 22. The reusable Linux runner starts
its own in-memory Table and Blob processes on available loopback ports, overrides
both test endpoints, and waits for readiness before starting tests. It stops only
those owned process groups on success, failure, timeout or interruption. Each run
gets a new output directory, so an old TRX cannot supply a passing result. Missing,
empty, failing or skipped test results fail verification. The job uploads its TRX
and emulator logs even after failure.

With Azurite and .NET on PATH, the same local commands are:

```sh
dotnet restore src/Niobium.Notification.Storage.Tests/Niobium.Notification.Storage.Tests.csproj --nologo
dotnet build src/Niobium.Notification.Storage.Tests/Niobium.Notification.Storage.Tests.csproj --configuration Release --no-restore --nologo --disable-build-servers -m:1
python scripts/run-storage-integration.py
```

Results are under `artifacts/storage/run-*`; `--results-directory` selects another
parent directory without deleting its existing contents. The runner limits test
execution to three minutes and emulator startup to twenty seconds per process;
the workflow has a fifteen-minute total limit. These real-adapter checks use the
pinned Niobium packages and synthetic local data. Queue timing and provider HTTP
responses remain controlled in the suite, so passing it does not establish live
broker recovery, provider deduplication or recipient delivery.

## B02 mandatory routing and validation

The owner required [durable queued submission for all tenants](durable-submission.md#all-tenants-use-durable-submission)
on 14 November 2026. `NotifyCommandConsumer` always uses the durable flow. There is
no enable switch, tenant filter or legacy queue fallback; obsolete option keys
cannot change routing. Follow the delivery sequence and current-head approval
requirements for this code change, without a separate enrollment/configuration step.

Feature validation uses the existing test environment and approved Notification
fixtures. Component tests cover every tenant, envelope identity, missing identities,
failed storage without fallback, and redelivery. Untracked redeliveries get a
verified Held/SubmissionUnknown record without another send; a first-registration
failure that left no row is also held conservatively. Real Table/Blob tests verify
tenant isolation, held/replay suppression across recreated consumers/repositories,
and both winners of the conditional hold-versus-registration race.
The deployed ContactUs check remains synchronous. The live durable fixture above
adds scheduled broker recovery and provider-identity verification; record its actual
current-head report before claiming those checks passed. The [continuity notes](durable-submission.md#operational-continuity-and-verification)
explain why historical legacy sends cannot be inferred from an empty durable inbox.

## Submission measurements

See [the instrument definitions and interpretation limits](submission-observability.md).
The candidate harness verifies the existing test Function App, its current workflow
service version and its configured Application Insights destination, then requires
the active legacy adapter's counter and duration to appear in Azure Monitor.
It observes the existing approved ContactUs send and polls only read operations
for up to six minutes. It never resends a notification to obtain telemetry.
An export or query failure fails the deployment check and still runs ownership-
checked fixture cleanup. The immutable main harness remains independently required.

The measurements use the current workflow identity and existing resources/settings.
They add no secret, telemetry resource or production fixture; queue routing is
defined by the mandatory consumer policy above.
The Functions detector's other resource metadata is retained while explicit
`SERVICE_NAME` and `SERVICE_VERSION` values are reapplied after it. All OpenTelemetry
signals using that resource now use the configured service identity; update queries
that previously relied on the detector's fallback name/version.
