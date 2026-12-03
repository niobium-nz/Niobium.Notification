# Provider delivery receipts

Queued submission and delivery are separate facts. `email.sent` confirms provider
submission; only a verified `email.delivered` confirms recipient mail-server
acceptance. Neither event proves inbox placement or reading. This implements the
Notification side of Invoicing Q28/B06; an invoice consumer and invoice lifecycle
transitions are separate work. Notification contains no invoice-specific routing.

## Authentication and durable capture

Resend calls `POST /webhooks/resend` on this environment's Function App origin.
There is no `/api` prefix. The endpoint accepts the exact raw body only after
validating the Svix `svix-id`, `svix-timestamp` and `svix-signature` headers:
HMAC-SHA256 over `id.timestamp.body`, decoded `whsec_` key, constant-time comparison,
and a five-minute timestamp tolerance. Multiple header values, invalid signatures,
oversized bodies and malformed recognized events fail closed. The body limit is
64 KiB and reading has a ten-second deadline. Configuration failures return 503;
authentication failures return 401. No raw body, signature or signing key is logged.

The handler acknowledges a recognized event only after the existing typed broker
accepts `CaptureNotificationReceiptCommand`. The private normalized command stores
the provider event/message identifiers, occurrence/capture timestamps, kind,
body digest and opaque correlation tags. It excludes addresses, subject, HTML and
raw webhook data. Unknown signed event types such as opens are acknowledged without
inventing delivery evidence. A queue failure leaves the HTTP call unsuccessful so
the provider can retry its stable event identity.

`NotificationReceiptDomain` registers each provider event with a conditional insert,
rejects reuse of its identity with changed content, verifies persistence and owns
correlation/publication transitions. The flow coordinates repository access and
publishes `NotificationDeliveryEvent` to `notificationdeliveryevent`. Publication
is marked complete only after broker acceptance and a verified conditional write.
A failed/lost acknowledgement can republish the same stable event identity; the
consumer must deduplicate it. There is no atomic transaction across Table and
Service Bus. Broker retries are finite; exhausted receipt commands require audited
operator recovery from the dead-letter queue, not an automatic new email.

## Model ownership and compatibility

`NotificationSubmission` adds the original operation, channel and a random receipt
proof. Its factory privately creates these values. The provider freezes opaque
`niobium_tenant`, `niobium_submission` and `niobium_proof` tags into the existing
immutable payload before submission. The domain persists the matching model proof.
Callers must not reconstruct the submission ID, tenant encoding or proof.

`NotificationReceipt.Provider` and `ID` use `EntityKey` attributes for the physical
Table keys. The model owns its private event-ID hash, version 1 representation and
outgoing event identity. Domains use finite publication/hold enums; repositories
perform the mapped Table I/O. The receipt flow neither mutates a submission nor
defines either model's key/hash representation. An early verified callback can
correlate through the frozen proof before the provider outcome write completes.

New receipt-bearing submission rows use version 3. The previous version-2 domain
rejects them before any replace-mode write, protecting Operation, Channel and
ReceiptProof during mixed-worker deployment or rollback. This is a deliberate
version fence: old workers cannot process new rows, and rollback must preserve
those rows and their queued wakes until compatible workers resume. Never downgrade
rows, delete suppression evidence or replay them as new operations.

Existing version-2 rows remain version 2 during reads/retries. Their key values,
provider idempotency keys, fingerprints and frozen payload bytes remain compatible.
They are not upgraded or assigned newly invented correlation. Legacy rows/payloads
without correlation stay unchanged. Their receipts are retained as Uncorrelated;
they do not become confirmed deliveries by matching an address, subject or guessed
operation. Missing/mismatched submissions or proofs and contradictory known provider
message IDs also hold the receipt. No migration, historical replay or resend is
performed. Material correction/recovery needs its separate audited operator flow.

## Consumer contract

`NotificationDeliveryEvent` is an additive Contracts type. It contains stable event
`ID`, original `NotificationID`, `Tenant`, opaque `SubmissionID`, `Channel`, provider
event/message IDs, kind and occurrence time. It contains no receipt proof or payload.
The seven kinds are Submitted, Delivered, Delayed, Bounced, Failed, Suppressed and
Complained. Distinct out-of-order receipts remain immutable facts. Consumers must
validate their own operation/tenant/channel correlation, deduplicate event IDs and
apply their own domain transitions. An older delay must not undo a later delivery;
a late delivery must not clear a cancelled invoice.

The typed broker publishes to the type-derived `notificationdeliveryevent` queue.
Each queue has competing-consumer semantics. Consumers that need their own copies
receive a dedicated queue in the same Notification namespace. Keep the namespace on
the existing Basic tier and configure named destinations explicitly. Follow the
[Niobium messaging convention](https://github.com/niobium-nz/Niobium/blob/ba660a5c12ca92ae0026625b368eb03e631a34e3/docs/messaging.md#confirmed-routing-convention).

Set `notificationDeliveryRoutes` in the environment's Bicep parameters with a
channel and queue for each consumer. Channel matches use ordinal case-sensitive
comparison. Queue names must use the `notificationdeliveryevent-` prefix followed
by a lowercase alphanumeric or hyphenated name. Queue names allow at most 48
characters so the provisioned `-2` and `-8` authorization-rule names meet Azure's
50-character limit. Supply a separate destination for each independently
consuming service. Infrastructure provisions the additional queue
and supplies the same route configuration to the Function App. The named-queue
adapter uses the Notification managed identity in the existing namespace.
Give each consumer Listen access scoped to its own queue and verify that grant
and its handling independently in the consuming service.

Notification sends the same event envelope to the typed queue and every matching
named destination. A receipt becomes Published when all those sends are acknowledged.
An uncertain send can leave the receipt pending and its next attempt can repeat a
send already acknowledged by a queue. Consumers deduplicate the stable event ID.
Routes apply to current publication attempts. Adding a route does not replay history.

The test deployment routes `ContactUs` receipts to
`notificationdeliveryevent-test-verification`. The live fixture peeks that queue
using its existing test-only permission pattern. It captures the queue's sequence
position before sending and validates the exact receipt generated by the fixture.
Older retained messages stay outside the fixture's bounded observation window.

Test and production route `Invoice` to `notificationdeliveryevent-invoicing`.
Notification provisions the queue and publishes the matching events. The
Invoicing deployment manages its own Azure Service Bus Data Receiver assignment
on that queue and uses its managed identity to authenticate.
See the [Invoicing delivery projection](https://github.com/niobium-nz/Niobium.Invoicing/blob/main/docs/invoice-lifecycle.md).

## Definitive submission outcomes

`NotificationSubmissionFailureEvent` reports one of two durable outcomes.
`TemplateMissing` records that Notification found no template for a new
operation. `ProviderRejected` records a definitive rejection of its first
submission. Rejection after an uncertain earlier attempt keeps the submission
held and produces no definitive failure event.

Notification reads its committed submission before publishing. The event ID
identifies that terminal write. A repeat of the same operation can publish
identical evidence, including after a lost acknowledgement, and the consumer
deduplicates by event ID. The event carries the original operation, tenant,
submission, channel, classification and stored failure time. The definitive
outcome contract is separate from provider receipt evidence.

The generic deployed fixture verifies a missing template for its owned tenant
and the `TestSubmissionFailure` channel. It uses the approved test recipient.
The committed submission has zero provider attempts and produces a correlated
event on the dedicated TEST queue `notificationsubmissionfailureevent-test-verify`.
An exact command replay produces the same event identity and timestamp at a new
queue sequence position while retaining the committed row's ETag. The harness
peeks using the queue-scoped Listen permission and retains the durable record
for broker recovery. This evidence covers the Notification publisher through
the real broker. Consumer projection is verified in the consuming service.

Configure `notificationSubmissionFailureRoutes` with an explicit channel and
named queue after the consumer is ready. These queues use the
`notificationsubmissionfailureevent-` prefix and the same Service Bus sender
configuration as delivery receipts. The default route list is empty. A failed
publication propagates so broker redelivery can retry it.

The service parameters provision `notificationsubmissionfailureevent-invoicing`
in TEST and production and route definitive `Invoice` failures to the deployed
Invoicing receiver in the matching environment. The production route follows
the live TEST status check and the production receiver deployment.
[Invoicing status projection](https://github.com/niobium-nz/Niobium.Invoicing/blob/main/docs/invoice-lifecycle.md#provider-delivery-receipts) ·
[Live TEST evidence](https://github.com/niobium-nz/Niobium.Invoicing/actions/runs/46927099265/artifacts/15693769481)

## Required environment configuration

In both GitHub environments, `test` and `prod`, set the environment secret
`APPSETTING_RESENDWEBHOOKOPTIONS__SIGNINGSECRETSJSON` to a JSON array containing one
to four Resend webhook signing secrets, for example `["whsec_<endpoint-key>"]`.
This is an example shape, not a usable key. Include every sending account's webhook
key when domain-scoped sending keys belong to different accounts. For rotation,
configure the new key alongside the current key, change the provider endpoint, then
retire the old key after its retry window. Do not paste values into chat or PRs.

The workflow projects the encrypted value through
`APPSETTING_KV_RESENDWEBHOOKOPTIONS__SIGNINGSECRETSJSON`. Existing generic hooks
write the existing vault secret `RESENDWEBHOOKOPTIONS--SIGNINGSECRETSJSON` and refresh
the Function App's `RESENDWEBHOOKOPTIONS__SIGNINGSECRETSJSON` Key Vault reference.
Only names/empty placeholders enter Bicep parameters. A configuration-only check
fails before package/provision/deploy when the bundle is absent or malformed.
There is no tenant enrollment or delivery-confirmation enable switch.

Configure each relevant Resend account's webhook to the respective environment's
HTTPS origin plus `/webhooks/resend`, subscribing to `email.sent`, `email.delivered`,
`email.delivery_delayed`, `email.bounced`, `email.failed`, `email.suppressed` and
`email.complained`. Keep test and production endpoints/keys distinct. The owner
confirmed both environments' endpoints and signing bundles are configured on
25 November 2026 (Pacific/Auckland). The live test checks the test callback and
matching publication. Coordinate production endpoint activation with deployment.

The additive resources are `NotificationReceipt`, `capturenotificationreceiptcommand`
and `notificationdeliveryevent` in existing storage/Service Bus. Their business
names are defaults in `infra/main.bicepparam`; any supplied name-list override must
retain all existing names and include these additions. Generic infrastructure
modules remain environment agnostic.

The receipt release uses the exact deployment workflow staged on protected main
in PR11. The current main harness accepts version-3 submissions and independently
verifies preserved correlation through a durable retry. Follow the reviewed
activation procedure and verify the current feature head through both harnesses.
Operator access follows the current manual process. Automated investigation and
copy authorization remain deferred.
[Reviewed activation](delivery-and-operations.md#reviewed-workflow-activation) ·
[Operator design](operator-recovery.md)

## Verification and limits

Local tests cover the official Svix fixed vector, raw-byte tampering, timestamp
boundaries, key rotation, request limits, capture privacy, duplicate/conflicting
events, early correlation, failed/lost publication, conditional-write conflicts and
malformed queue envelopes. Real loopback Table/Blob tests verify private-init mapping,
persisted frozen tags, restart recovery, out-of-order immutable receipts and actual
stale ETags. A pinned copy of the prior production model/domain executes through
the real adapters: the version-2 control reproduces metadata loss, while version-3
rows reject the old writer and preserve their ETag/correlation. The existing legacy
fixture still retries a real version-2 row without upgrading it. These are not
evidence of a configured provider webhook.

The deployed candidate fixture observes the already-owned live send and requires
its real Delivered receipt to reach Published with matching provider ID and stored
proof. It creates no fake receipt, sends no additional email and only reads its own
receipt records. It retains the durable receipt/submission evidence. This check
shares the existing work deadline and fixed cleanup reserve. The immutable-main
harness independently verifies its installed checks. Production verification remains
GET `/health` only; no callback, notification, queue or fixture operation is performed.

Record exact-head candidate/trusted/storage evidence, native review, separate formal
approval, protected merge, production report and package result before calling this
delivered. Do not describe local tests or provider submission as confirmed delivery.

Protocol references: [Resend webhook verification](https://resend.com/docs/webhooks/verify-webhooks-requests),
[delivered semantics and payload](https://resend.com/docs/webhooks/emails/delivered),
[retry and ordering behavior](https://resend.com/docs/webhooks/create-webhook),
and [Svix manual verification](https://docs.svix.com/receiving/verifying-payloads/how-manual).
