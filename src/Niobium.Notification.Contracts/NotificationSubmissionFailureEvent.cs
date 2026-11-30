using Niobium.Messaging;

namespace Niobium.Notification;

public enum NotificationSubmissionFailureKind
{
    TemplateMissing = 1,
    ProviderRejected = 2,
}

/// <summary>Definitive internal submission evidence associated with a durable notification operation.</summary>
public sealed class NotificationSubmissionFailureEvent : DomainEvent
{
    public required Guid Tenant { get; set; }
    public required string NotificationID { get; set; }
    public required string SubmissionID { get; set; }
    public required string Channel { get; set; }
    public NotificationSubmissionFailureKind Kind { get; set; }
    public DateTimeOffset OccurredAt { get; set; }
}
