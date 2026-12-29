import { describe, expect, it } from "vitest";
import { summarizeMailboxUnread } from "../unreadCounts";

describe("summarizeMailboxUnread", () => {
  it("groups unread inbox threads by mailbox and category", () => {
    const result = summarizeMailboxUnread(
      ["mb1", "mb2"],
      [
        { id: "t1", mailboxId: "mb1", category: "primary" },
        { id: "t2", mailboxId: "mb1", category: "important" },
        { id: "t3", mailboxId: "mb1" },
        { id: "t4", mailboxId: "mb2", category: "spam" },
        { id: "t5", mailboxId: "missing", category: "social" },
      ],
      [{ threadId: "t3", isRead: true }],
    );

    expect(result.get("mb1")).toEqual({
      unreadCount: 2,
      categoryUnreadCounts: {
        primary: 1,
        important: 1,
        social: 0,
        promotions: 0,
        spam: 0,
      },
    });
    expect(result.get("mb2")).toEqual({
      unreadCount: 1,
      categoryUnreadCounts: {
        primary: 0,
        important: 0,
        social: 0,
        promotions: 0,
        spam: 1,
      },
    });
    expect(result.has("missing")).toBe(false);
  });

  it("ignores archived, trashed and read threads", () => {
    const result = summarizeMailboxUnread(
      ["mb1"],
      [
        { id: "read", mailboxId: "mb1", category: "primary" },
        { id: "archived", mailboxId: "mb1", category: "social" },
        { id: "trashed", mailboxId: "mb1", category: "promotions" },
        { id: "unread", mailboxId: "mb1", category: "social" },
      ],
      [
        { threadId: "read", isRead: true },
        { threadId: "archived", isArchived: true },
        { threadId: "trashed", isTrashed: true },
      ],
    );

    expect(result.get("mb1")).toEqual({
      unreadCount: 1,
      categoryUnreadCounts: {
        primary: 0,
        important: 0,
        social: 1,
        promotions: 0,
        spam: 0,
      },
    });
  });
});
