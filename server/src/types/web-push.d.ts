declare module "web-push" {
  export interface PushSubscription {
    endpoint: string;
    keys: {
      p256dh: string;
      auth: string;
    };
  }

  export function setVapidDetails(
    subject: string,
    publicKey: string,
    privateKey: string,
  ): void;

  export function sendNotification(
    subscription: PushSubscription,
    payload: string | Buffer,
    options?: {
      TTL?: number;
      topic?: string;
      urgency?: "very-low" | "low" | "normal" | "high";
      contentEncoding?: string;
      headers?: Record<string, string>;
    },
  ): Promise<void>;
}
