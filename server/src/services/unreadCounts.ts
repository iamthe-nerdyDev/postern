import { type MailCategory } from "../domain/entities";

export const MAIL_CATEGORIES: readonly MailCategory[] = [
  "primary",
  "important",
  "social",
  "promotions",
  "spam",
];

export type UnreadByCategory = Record<MailCategory, number>;

export interface MailboxUnreadCounts {
  unreadCount: number;
  categoryUnreadCounts: UnreadByCategory;
}

interface ThreadLike {
  id: string;
  mailboxId: string;
  category?: MailCategory | null;
}

interface ThreadStateLike {
  threadId: string;
  isRead?: boolean;
  isArchived?: boolean;
  isTrashed?: boolean;
}

export function emptyCategoryUnread(): UnreadByCategory {
  return {
    primary: 0,
    important: 0,
    social: 0,
    promotions: 0,
    spam: 0,
  };
}

export function summarizeMailboxUnread(
  mailboxIds: string[],
  threads: ThreadLike[],
  states: ThreadStateLike[],
): Map<string, MailboxUnreadCounts> {
  const result = new Map<string, MailboxUnreadCounts>();
  for (const mailboxId of mailboxIds) {
    result.set(mailboxId, {
      unreadCount: 0,
      categoryUnreadCounts: emptyCategoryUnread(),
    });
  }

  const statesByThread = new Map(
    states.map((state) => [state.threadId, state]),
  );

  for (const thread of threads) {
    const counts = result.get(thread.mailboxId);
    if (!counts) continue;

    const state = statesByThread.get(thread.id);
    if (state?.isRead || state?.isArchived || state?.isTrashed) continue;

    const category = thread.category ?? "primary";
    counts.unreadCount += 1;
    counts.categoryUnreadCounts[category] += 1;
  }

  return result;
}
