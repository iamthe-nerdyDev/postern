import {
  PushNotifier,
  PushNotificationPayload,
  PushSubscription,
} from "./pushNotifier";
import { setVapidDetails, sendNotification } from "web-push";

export class WebPushNotifier implements PushNotifier {
  constructor(
    vapidPublicKey: string,
    vapidPrivateKey: string,
    vapidSubject: string,
  ) {
    setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey);
  }

  async send(
    subscription: PushSubscription,
    payload: PushNotificationPayload,
  ): Promise<void> {
    await sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.keys.p256dh,
          auth: subscription.keys.auth,
        },
      },
      JSON.stringify(payload),
      {
        TTL: 24 * 60 * 60,
        urgency: "high",
      },
    );
  }
}
