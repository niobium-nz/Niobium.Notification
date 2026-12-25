# Signed framework package adoption (December 2026)

The current direct framework references align with the independently verified
signed packages. Service-owned notification contracts and production delivery
provider configuration are unchanged.

| Existing framework reference | Signed version |
|---|---|
| Niobium.Abstractions, Niobium.File, Niobium.Messaging | 5.0.139 |
| Niobium.Platform.Notification.Email, Niobium.Platform.Notification.Email.Resend | 5.0.139 |
| Niobium.Platform.Functions, Niobium.Platform.Captcha.ReCaptcha | 5.0.139 |
| Niobium.Platform.StorageTable, Niobium.Platform.Blob, Niobium.Platform.ServiceBus | 5.0.142 |

The actual official NuGet restore resolves dependencies Database.StorageTable,
File.Blob, Identity, Messaging.ServiceBus and Platform.Identity at 5.0.142,
and Abstractions, File, Helper, Messaging and Platform at 5.0.139 without
restore warnings. Framework main sources are [4ef05708](https://github.com/niobium-nz/Niobium/commit/4ef057081d193c517f72366eaa18cc9fcaa4ae59)
and [59ca7757](https://github.com/niobium-nz/Niobium/commit/59ca77572d04ce58fc0ed1384420fce05dbbc494).
Their repository-signed artifacts and exact package metadata were independently
verified. The separate new SendGrid adapter is not introduced into this
existing Resend-based service.

The existing storage test's reflection seam now seeds only its own per-host
configured-client cache, keyed by the actual endpoint and SDK settings. The
real framework Blob repository still performs all storage I/O against the
fixture's isolated Azurite container. There is no mutable process-global cache,
no new production dependency or cloud credential use. Parallel fixtures retain
their independent containers, table namespaces and cleanup.

Local official-feed proof: complete Release solution and separate storage test
project build 0 warnings/errors; 292/292 core tests and all 22 Blob/Table
storage tests passed. Local storage used fresh loopback Azurite 3.35.0 and
direct test executable (the local executor does not permit the optional
test-runner named-pipe reporter). The unchanged hosted storage workflow must
independently exercise its pinned Azurite 3.37.0 with the standard TRX gate.
No live email or cloud data operation was performed locally. Normal hosted
TEST, native reviews, and independent formal approval remain prerequisites
for merging or normal production/package delivery.
