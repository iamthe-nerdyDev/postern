import {
  PushNotifier,
  PushNotificationPayload,
} from "../providers/pushNotifier";
import { PushSubscriptionRepository } from "../repositories/pushSubscription";
import { MailboxStateRepository } from "../repositories/mailboxState";
import { ThreadStateRepository } from "../repositories/threadState";
import { type RecipientRole } from "../domain/entities";
import { MailboxRepository } from "../repositories/mailbox";
import { UserRepository } from "../repositories/user";

export interface PushServiceDeps {
  pushNotifier: PushNotifier;
  pushSubscriptionRepository: PushSubscriptionRepository;
  threadStateRepository: ThreadStateRepository;
  userRepository: UserRepository;
  mailboxRepository: MailboxRepository;
  mailboxStateRepository: MailboxStateRepository;
}

export interface PushMailContext {
  mailboxId: string;
  threadId: string;
  role: RecipientRole;
}

const ROLE_PRIORITY: Record<RecipientRole, number> = {
  to: 3,
  bcc: 2,
  cc: 1,
};

export class PushService {
  private readonly pushNotifier: PushNotifier;
  private readonly pushSubscriptionRepository: PushSubscriptionRepository;
  private readonly threadStateRepository: ThreadStateRepository;
  private readonly userRepository: UserRepository;
  private readonly mailboxRepository: MailboxRepository;
  private readonly mailboxStateRepository: MailboxStateRepository;

  constructor(deps: PushServiceDeps) {
    this.pushNotifier = deps.pushNotifier;
    this.pushSubscriptionRepository = deps.pushSubscriptionRepository;
    this.threadStateRepository = deps.threadStateRepository;
    this.userRepository = deps.userRepository;
    this.mailboxRepository = deps.mailboxRepository;
    this.mailboxStateRepository = deps.mailboxStateRepository;
  }

  private async deliver(
    subscription: {
      endpoint: string;
      keys: {
        p256dh: string;
        auth: string;
      };
    },
    payload: PushNotificationPayload,
  ): Promise<{ ok: boolean; status?: number; message?: string }> {
    try {
      await this.pushNotifier.send(subscription, payload);
      return { ok: true };
    } catch (err: any) {
      const status = Number(err?.statusCode ?? err?.status) || undefined;
      const rawMessage = err?.body || err?.message || "Push delivery failed";
      const message =
        typeof rawMessage === "string"
          ? rawMessage.slice(0, 200)
          : JSON.stringify(rawMessage).slice(0, 200);
      if (
        status === 401 ||
        status === 403 ||
        status === 404 ||
        status === 410
      ) {
        await this.pushSubscriptionRepository
          .deleteByEndpoint(subscription.endpoint)
          .catch(() => {});
      }

      return { ok: false, status, message };
    }
  }

  async notifyNewMessage({
    contexts,
    senderAddress,
    senderName,
    subject,
    snippet,
  }: {
    contexts: PushMailContext[];
    senderAddress: string;
    senderName?: string;
    subject: string;
    snippet: string;
  }): Promise<number> {
    if (contexts.length === 0) return 0;

    const mailboxCache = new Map<
      string,
      Awaited<ReturnType<MailboxRepository["findById"]>>
    >();

    const candidates = new Map<
      string,
      Array<{ context: PushMailContext; role: RecipientRole }>
    >();

    for (const context of contexts) {
      let mailbox = mailboxCache.get(context.mailboxId);
      if (mailbox === undefined) {
        mailbox = await this.mailboxRepository.findById(context.mailboxId);
        mailboxCache.set(context.mailboxId, mailbox);
      }

      if (!mailbox) continue;
      const userIds =
        mailbox.type === "personal"
          ? mailbox.ownerUserId
            ? [mailbox.ownerUserId]
            : []
          : [...mailbox.memberUserIds];

      for (const userId of new Set(userIds)) {
        const list = candidates.get(userId) ?? [];
        list.push({ context, role: context.role });
        candidates.set(userId, list);
      }
    }

    const sender = senderAddress.toLowerCase();
    let sent = 0;

    for (const [userId, list] of candidates) {
      const user = await this.userRepository.findById(userId);
      if (!user || !user.isActive) continue;
      if (user.email.toLowerCase() === sender) continue;

      list.sort((a, b) => ROLE_PRIORITY[b.role] - ROLE_PRIORITY[a.role]);

      let chosen: { context: PushMailContext; role: RecipientRole } | null =
        null;
      for (const candidate of list) {
        const mailboxState =
          await this.mailboxStateRepository.findByUserAndMailbox(
            userId,
            candidate.context.mailboxId,
          );
        if (mailboxState?.isMuted) continue;

        const state = await this.threadStateRepository.findByUserAndThread(
          userId,
          candidate.context.threadId,
        );

        if (state?.isMuted) continue;
        chosen = candidate;
        break;
      }

      if (!chosen) continue;

      const isCcOnly = list.every((c) => c.role === "cc");
      if (isCcOnly && !user.notifyOnCc) continue;

      const senderLabel = senderName || senderAddress;
      const chosenMailbox = mailboxCache.get(chosen.context.mailboxId);
      const mailboxAddress = chosenMailbox?.address?.toLowerCase();
      const mailboxName = chosenMailbox?.displayName?.trim();
      const mailboxLabel = mailboxAddress
        ? mailboxName && mailboxName.toLowerCase() !== mailboxAddress
          ? `${mailboxName} (${mailboxAddress})`
          : mailboxAddress
        : undefined;
      const subjectLine = subject || "(no subject)";
      const payload: PushNotificationPayload = {
        title: isCcOnly ? `CC: ${senderLabel}` : senderLabel,
        body: `${mailboxLabel ? `In ${mailboxLabel}: ` : ""}${subjectLine}${snippet ? ` - ${snippet}` : ""}`,
        url: `/t/${chosen.context.threadId}`,
        tag: chosen.context.threadId,
        ...(mailboxLabel ? { mailbox: mailboxLabel } : {}),
      };

      const subscriptions =
        await this.pushSubscriptionRepository.findByUser(userId);

      for (const sub of subscriptions) {
        const result = await this.deliver(sub, payload);
        if (result.ok) {
          sent++;
        }
      }
    }

    return sent;
  }

  async sendTestNotification(
    userId: string,
  ): Promise<{ sent: number; failed: number; errors: string[] }> {
    const user = await this.userRepository.findById(userId);
    if (!user) {
      return {
        sent: 0,
        failed: 0,
        errors: [],
      };
    }

    const subs = await this.pushSubscriptionRepository.findByUser(userId);
    let sent = 0;
    let failed = 0;
    const errors: string[] = [];
    for (const sub of subs) {
      const result = await this.deliver(sub, {
        title: "Postern",
        body: "Test notification",
        url: "/",
        tag: "test",
      });

      if (result.ok) {
        sent++;
      } else {
        failed++;
        if (result.message) {
          errors.push(result.message);
        }
      }
    }

    return { sent, failed, errors };
  }
}
