export interface PushNotificationPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  mailbox?: string;
}

export interface PushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushNotifier {
  send(
    subscription: PushSubscription,
    payload: PushNotificationPayload,
  ): Promise<void>;
}
