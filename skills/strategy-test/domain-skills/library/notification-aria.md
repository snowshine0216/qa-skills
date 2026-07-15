**Purpose:** Durable notes for notification aria on library.
**Related:** [./README.md](./README.md)

## Library snapshot toasts announce via ARIA: inner .ant-notification-notice-with-icon has role=alert AND title span.mstrd-Notification-message has role=status aria-live=polite; the outer .ant-notification / .ant-notification-notice wrappers have no live semantics.

```text
notice.querySelector('.ant-notification-notice-with-icon').getAttribute('role') === 'alert'; notice.querySelector('.mstrd-Notification-message').getAttribute('aria-live') === 'polite'
```

Evidence: Batch Create Snapshot produced two Ant toasts in div.ant-notification.ant-notification-bottomRight. The container and each div.ant-notification-notice carry role=null and aria-live=null. The inner content wrapper div.ant-notification-notice-with-icon carries role='alert' (implicit assertive) for BOTH the 'Creating snapshots' toast and the 'Snapshot creation partially failed' (done) toast. The title span.mstrd-Notification-message additionally carries role='status' aria-live='polite' ('Creating snapshots' / 'Snapshot creation partially failed'). A separate div.mstrd-FloatNotifications[role=status][aria-live=polite] exists but stays empty for these toasts.
