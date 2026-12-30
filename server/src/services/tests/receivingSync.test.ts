import { describe, it, expect, vi } from "vitest";
import { ReceivingService } from "../receiving";

describe("ReceivingService.syncMailboxHistory", () => {
  function setup() {
    const mailboxes = [
      {
        _id: "mb-a",
        id: "mb-a",
        address: "a@example.com",
        type: "personal",
        ownerUserId: "u1",
        memberUserIds: ["u1"],
        isActive: true,
      },
      {
        _id: "mb-b",
        id: "mb-b",
        address: "b@example.com",
        type: "personal",
        ownerUserId: "u2",
        memberUserIds: ["u2"],
        isActive: true,
      },
    ];
    const messages: any[] = [];
    const threads: any[] = [];
    const unrouted: any[] = [];
    const notifyNewMessage = vi.fn(async () => 0);

    const provider = {
      listReceivedEmailsForRecipient: vi.fn(async () => ({
        emails: [{ id: "e1" }, { id: "e2" }],
        hasMore: false,
      })),
      getReceivedEmail: vi.fn(async (id: string) => ({
        from: { email: "sender@example.com", name: "Sender" },
        to:
          id === "e1"
            ? [{ email: "a@example.com" }]
            : [{ email: "a@example.com" }, { email: "b@example.com" }],
        cc: [],
        bcc: [],
        subject: `Subject ${id}`,
        text: `Body ${id}`,
        headers: { "message-id": `<${id}@example.com>` },
        attachments: [],
      })),
      listSentEmails: vi.fn(async () => ({ emails: [], hasMore: false })),
      getSentEmail: vi.fn(async () => ({})),
    };

    const service = new ReceivingService({
      emailProvider: provider as any,
      messageRepository: {
        findByMailboxAndResendEmailId: async (
          mailboxId: string,
          resendEmailId: string,
        ) =>
          messages.find(
            (m) =>
              m.mailboxId === mailboxId && m.resendEmailId === resendEmailId,
          ) ?? null,
        insertOne: async (doc: any) => {
          messages.push(doc);
        },
      } as any,
      threadRepository: {
        findByMailbox: async (mailboxId: string) =>
          threads.filter((t) => t.mailboxId === mailboxId),
        insertOne: async (doc: any) => {
          threads.push(doc);
        },
        findById: async (id: string) =>
          threads.find((t) => t.id === id) ?? null,
        updateLastMessage: async (id: string, patch: any) => {
          const t = threads.find((x) => x.id === id);
          if (t) Object.assign(t, patch);
        },
      } as any,
      threadStateRepository: { upsert: async () => {} } as any,
      mailboxRepository: {
        findById: async (id: string) =>
          mailboxes.find((m) => m.id === id) ?? null,
        find: async () => mailboxes,
      } as any,
      unroutedEmailRepository: {
        insertOne: async (doc: any) => {
          unrouted.push(doc);
        },
      } as any,
      auditLogRepository: { create: async () => {} } as any,
      pushService: { notifyNewMessage } as any,
    });

    return { service, messages, threads, unrouted, notifyNewMessage, provider };
  }

  it("imports only into the selected inbox and skips already stored mail", async () => {
    const { service, messages, threads, unrouted, notifyNewMessage, provider } =
      setup();

    const first = await service.syncMailboxHistory("mb-a");
    expect(first).toEqual({
      imported: 2,
      skipped: 0,
      failed: 0,
      scanned: 2,
      hasMore: false,
    });
    expect(provider.listReceivedEmailsForRecipient).toHaveBeenCalledWith({
      recipient: "a@example.com",
      limit: 100,
      after: undefined,
    });
    expect(messages.map((m) => [m.resendEmailId, m.mailboxId])).toEqual([
      ["e1", "mb-a"],
      ["e2", "mb-a"],
    ]);
    expect(threads).toHaveLength(2);
    expect(threads.map((t) => t.messageCount)).toEqual([1, 1]);
    expect(unrouted).toHaveLength(0);
    expect(notifyNewMessage).not.toHaveBeenCalled();

    const second = await service.syncMailboxHistory("mb-a");
    expect(second).toEqual({
      imported: 0,
      skipped: 2,
      failed: 0,
      scanned: 2,
      hasMore: false,
    });
  });

  it("keeps new inbound threads at one message and adds replies to the same thread", async () => {
    const { service, provider, messages, threads } = setup();
    provider.listReceivedEmailsForRecipient.mockResolvedValue({
      emails: [{ id: "r1" }, { id: "r2" }],
      hasMore: false,
    });
    provider.getReceivedEmail.mockImplementation(async (id: string) => ({
      from: { email: "sender@example.com", name: "Sender" },
      to: [{ email: "a@example.com" }],
      cc: [],
      bcc: [],
      subject: id === "r2" ? "Re: Original" : "Original",
      text: `Body ${id}`,
      headers:
        id === "r2"
          ? {
              "message-id": "<reply@example.com>",
              "in-reply-to": "<original@example.com>",
              references: "<original@example.com>",
            }
          : { "message-id": "<original@example.com>" },
      attachments: [],
    }));

    await service.processReceivedEmail("r1", { mailboxId: "mb-a" });
    expect(threads).toHaveLength(1);
    expect(threads[0].messageCount).toBe(1);

    await service.processReceivedEmail("r2", { mailboxId: "mb-a" });
    expect(threads).toHaveLength(1);
    expect(threads[0].messageCount).toBe(2);
    expect(messages).toHaveLength(2);
    expect(messages[1].threadId).toBe(threads[0].id);
  });

  it("normalizes JSON-stringified and array References headers when threading", async () => {
    const { service, provider, messages, threads } = setup();
    provider.listReceivedEmailsForRecipient.mockResolvedValue({
      emails: [{ id: "json-ref" }],
      hasMore: false,
    });
    provider.getReceivedEmail.mockResolvedValue({
      from: { email: "sender@example.com", name: "Sender" },
      to: [{ email: "a@example.com" }],
      cc: [],
      bcc: [],
      subject: "Re: Hiiiii",
      text: "Body",
      headers: {
        "Message-ID": "<latest@example.com>",
        "In-Reply-To": "<prev@example.com>",
        References:
          '["<one@example.com>","<prev@example.com>"]',
      },
      attachments: [],
    });

    await service.processReceivedEmail("json-ref", { mailboxId: "mb-a" });

    expect(messages[0].references).toEqual([
      "one@example.com",
      "prev@example.com",
    ]);
    expect(messages[0].inReplyTo).toBe("prev@example.com");
    expect(threads[0].rfcMessageIds).toEqual([
      "latest@example.com",
      "one@example.com",
      "prev@example.com",
    ]);
    expect(threads[0].messageCount).toBe(1);
  });

  it("imports sent mail from Resend and joins it with a received reply", async () => {
    const { service, provider, messages, threads } = setup();
    provider.listReceivedEmailsForRecipient.mockResolvedValue({
      emails: [{ id: "reply-1" }],
      hasMore: false,
    });
    provider.getReceivedEmail.mockResolvedValue({
      from: { email: "sender@example.com", name: "Sender" },
      to: [{ email: "a@example.com" }],
      cc: [],
      bcc: [],
      subject: "Re: Original",
      text: "Reply body",
      headers: {
        "message-id": "<reply@example.com>",
        "in-reply-to": "<original@example.com>",
        references: "<original@example.com>",
      },
      attachments: [],
    });
    provider.listSentEmails.mockResolvedValue({
      emails: [
        {
          id: "sent-other",
          from: "other@example.com",
          to: ["someone@example.com"],
          subject: "Ignore me",
          created_at: "2026-12-29 18:03:06.633000+00",
        },
        {
          id: "sent-1",
          from: "Sender <a@example.com>",
          to: ["sender@example.com"],
          subject: "Original",
          created_at: "2026-12-29 18:03:06.633000+00",
          last_event: "delivered",
        },
      ],
      hasMore: false,
    });
    provider.getSentEmail.mockResolvedValue({
      from: { email: "a@example.com", name: "Sender" },
      to: [{ email: "sender@example.com" }],
      cc: [],
      bcc: [],
      subject: "Original",
      text: "Original body",
      message_id: "<original@example.com>",
      created_at: "2026-12-29 18:03:06.633000+00",
      last_event: "delivered",
    });

    const result = await service.syncMailboxHistory("mb-a");
    expect(result.imported).toBe(2);
    expect(result.failed).toBe(0);
    expect(threads).toHaveLength(1);
    expect(threads[0].messageCount).toBe(2);
    expect(messages).toHaveLength(2);
    const sent = messages.find((m) => m.resendEmailId === "sent-1");
    expect(sent.direction).toBe("out");
    expect(sent.status).toBe("delivered");
    expect(sent.rfcMessageId).toBe("original@example.com");
    expect(provider.getSentEmail).toHaveBeenCalledTimes(1);
    expect(provider.getSentEmail).toHaveBeenCalledWith("sent-1");
  });
});
