import { Address, AttachmentItem } from "../domain/entities";

export class ThreadingService {
  normalizeSubject(subject: string): string {
    let s = (subject || "").trim().toLowerCase();
    const prefixes = ["re:", "fw:", "fwd:"];

    let changed = true;
    while (changed) {
      changed = false;
      for (const prefix of prefixes) {
        if (s.startsWith(prefix)) {
          s = s.slice(prefix.length).trim();
          changed = true;
        }
      }
    }

    return s;
  }

  /**
   * Find an existing thread for an inbound message, or return null to create a
   * new one.
   *
   * @param threads - existing threads in the same mailbox
   * @param message - the inbound message
   * @param now - current time (for the 30-day window)
   */
  findThread(
    threads: Array<{
      id: string;
      normalizedSubject: string;
      participants: string[];
      rfcMessageIds: string[];
      lastMessageAt: Date;
    }>,
    message: {
      inReplyTo?: string;
      references: string[];
      from: Address;
      to: Address[];
      cc: Address[];
      subject: string;
    },
    now: Date,
  ): string | null {
    const messageIds = new Set([
      ...(message.inReplyTo ? [message.inReplyTo] : []),
      ...message.references,
    ]);

    // rule 1: match by rfcMessageId
    for (const thread of threads) {
      for (const id of messageIds) {
        if (id && thread.rfcMessageIds.includes(id)) {
          return thread.id;
        }
      }
    }

    // rule 2: match by normalized subject + shared participant + 30-day window
    const normalized = this.normalizeSubject(message.subject);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const participantAddresses = new Set(
      [...message.to, ...message.cc, message.from]
        .map((a) => a.address.toLowerCase())
        .filter(Boolean),
    );

    for (const thread of threads) {
      if (thread.normalizedSubject !== normalized) continue;
      if (thread.lastMessageAt < thirtyDaysAgo) continue;
      const sharesParticipant = thread.participants.some((p) =>
        participantAddresses.has(p.toLowerCase()),
      );

      if (sharesParticipant) return thread.id;
    }

    return null;
  }

  participantsOf(addresses: Address[]): string[] {
    return [...new Set(addresses.map((a) => a.address.toLowerCase()))].sort();
  }

  attachmentItem(
    id: string,
    attachment: {
      filename: string;
      contentType: string;
      size: number;
      id?: string;
      contentId?: string;
    },
  ): AttachmentItem {
    return {
      id,
      filename: attachment.filename,
      contentType: attachment.contentType,
      size: attachment.size,
      resendAttachmentId: attachment.id,
      contentId: attachment.contentId,
      isInline: Boolean(attachment.contentId),
    };
  }
}
