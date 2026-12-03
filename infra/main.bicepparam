using 'main.bicep'

var targetEnvironment = readEnvironmentVariable('AZURE_ENV_NAME', 'dev')

param environmentName = targetEnvironment
var deployInvoiceDestination = targetEnvironment == 'test' || targetEnvironment == 'prod'
var invoiceReceiptQueue = 'notificationdeliveryevent-invoicing'
var invoiceFailureQueue = 'notificationsubmissionfailureevent-invoicing'
var configuredQueueNames = readEnvironmentVariable('SERVICE_BUS_QUEUE_NAMES', 'subscribecommand,notifycommand,subscribedevent,capturenotificationreceiptcommand,notificationdeliveryevent')
var configuredQueues = empty(configuredQueueNames) ? [] : split(configuredQueueNames, ',')
var invoiceFailureQueues = deployInvoiceDestination ? [invoiceFailureQueue] : []

param notificationDeliveryRoutes = concat(deployInvoiceDestination ? [
  {
    channel: 'Invoice'
    queue: invoiceReceiptQueue
  }
] : [], targetEnvironment == 'test' ? [
  {
    channel: 'ContactUs'
    queue: 'notificationdeliveryevent-test-verification'
  }
] : [])
param notificationSubmissionFailureRoutes = concat(deployInvoiceDestination ? [
  {
    channel: 'Invoice'
    queue: invoiceFailureQueue
  }
] : [], targetEnvironment == 'test' ? [
  {
    channel: 'TestSubmissionFailure'
    queue: 'notificationsubmissionfailureevent-test-verify'
  }
] : [])
param appShortName = readEnvironmentVariable('APP_SHORT_NAME', 'niobiumnotify')
param customDomainName = readEnvironmentVariable('CUSTOM_DOMAIN_NAME', '')
param serviceBusQueueNames = join(union(configuredQueues, invoiceFailureQueues), ',')
param storageTableNames = readEnvironmentVariable('STORAGE_TABLE_NAMES', 'Subscription,Template,NotificationSubmission,NotificationReceipt')
param isInteractiveDeployer = bool(readEnvironmentVariable('IS_INTERACTIVE_DEPLOYER', 'true'))
