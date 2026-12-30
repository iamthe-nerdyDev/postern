import { PushService, type PushMailContext } from "../push";
import { describe, it, expect, vi } from "vitest";

function makeService(opts: {
  users: Record<string, any>;
  mailboxes: Record<string, any>;
  states?: Record<string, any>;
  mailboxStates?: Record<string, any>;
  subscriptions?: Record<string, any[]>;
  failEndpoints?: Record<string, number>;
}) {
  const sent: Array<{ endpoint: string; payload: any }> = [];
  const deleted: string[] = [];
  const subs: Record<string, any[]> = {};
  for (const [k, v] of Object.entries(opts.subscriptions ?? {}))
    subs[k] = [...v];

  const notifier = {
    send: vi.fn(async (sub: any, payload: any) => {
      const status = opts.failEndpoints?.[sub.endpoint];
      if (status) {
        const err: any = new Error("push failed");
        err.statusCode = status;
        throw err;
      }
      sent.push({ endpoint: sub.endpoint, payload });
    }),
  };
  const subscriptionRepo = {
    findByUser: async (userId: string) => subs[userId] ?? [],
    deleteByEndpoint: async (endpoint: string) => {
      deleted.push(endpoint);
      for (const uid of Object.keys(subs)) {
        subs[uid] = subs[uid].filter((s) => s.endpoint !== endpoint);
      }
    },
  };
  const service = new PushService({
    pushNotifier: notifier,
    pushSubscriptionRepository: subscriptionRepo as any,
    threadStateRepository: {
      findByUserAndThread: async (userId: string, threadId: string) =>
        opts.states?.[`${userId}:${threadId}`] ?? null,
    } as any,
    userRepository: {
      findById: async (id: string) => opts.users[id] ?? null,
    } as any,
    mailboxRepository: {
      findById: async (id: string) => opts.mailboxes[id] ?? null,
    } as any,
    mailboxStateRepository: {
      findByUserAndMailbox: async (userId: string, mailboxId: string) =>
        opts.mailboxStates?.[`${userId}:${mailboxId}`] ?? null,
    } as any,
  });
  return { service, sent, deleted };
}

const sub = (endpoint: string) => ({
  endpoint,
  keys: { p256dh: "p", auth: "a" },
});

describe("PushService.notifyNewMessage", () => {
  const users = {
    u1: {
      id: "u1",
      email: "one@example.com",
      isActive: true,
      notifyOnCc: true,
    },
    u2: {
      id: "u2",
      email: "two@example.com",
      isActive: true,
      notifyOnCc: true,
    },
    u3: {
      id: "u3",
      email: "three@example.com",
      isActive: true,
      notifyOnCc: false,
    },
  };
  const mailboxes = {
    personal: {
      id: "personal",
      type: "personal",
      address: "one@example.com",
      displayName: "One",
      ownerUserId: "u1",
      memberUserIds: [],
    },
    group: {
      id: "group",
      type: "group",
      address: "team@example.com",
      displayName: "Support Team",
      memberUserIds: ["u1", "u2", "u3"],
    },
  };

  it("sends one notification per user even when several mailboxes matched", async () => {
    const { service, sent } = makeService({
      users,
      mailboxes,
      subscriptions: { u1: [sub("u1-device")], u2: [sub("u2-device")] },
    });
    const contexts: PushMailContext[] = [
      { mailboxId: "personal", threadId: "t1", role: "to" },
      { mailboxId: "group", threadId: "t2", role: "cc" },
    ];
    const count = await service.notifyNewMessage({
      contexts,
      senderAddress: "sender@example.com",
      senderName: "Sender",
      subject: "Hello",
      snippet: "Body preview",
    });
    expect(count).toBe(2);
    expect(sent.filter((s) => s.endpoint === "u1-device")).toHaveLength(1);
    // u1 was a direct recipient via one mailbox, so no CC prefix.
    const u1 = sent.find((s) => s.endpoint === "u1-device")!.payload;
    expect(u1.title).toBe("Sender");
    expect(u1.mailbox).toBe("One (one@example.com)");
    expect(u1.body).toContain("In One (one@example.com): Hello");
    // u2 was only CC'd: title prefixed and tag points at the matching thread.
    const u2 = sent.find((s) => s.endpoint === "u2-device")!.payload;
    expect(u2.title).toBe("CC: Sender");
    expect(u2.mailbox).toBe("Support Team (team@example.com)");
    expect(u2.body).toContain("In Support Team (team@example.com): Hello");
    expect(u2.url).toBe("/t/t2");
    expect(u2.tag).toBe("t2");
  });

  it("skips Cc-only users who turned notifyOnCc off", async () => {
    const { service, sent } = makeService({
      users,
      mailboxes,
      subscriptions: { u3: [sub("u3-device")] },
    });
    await service.notifyNewMessage({
      contexts: [{ mailboxId: "group", threadId: "t2", role: "cc" }],
      senderAddress: "sender@example.com",
      subject: "Hello",
      snippet: "Body",
    });
    expect(sent).toHaveLength(0);
  });

  it("skips muted threads and mail sent by the user themselves", async () => {
    const { service, sent } = makeService({
      users,
      mailboxes,
      states: { "u1:t1": { isMuted: true } },
      subscriptions: { u1: [sub("u1-device")], u2: [sub("u2-device")] },
    });
    await service.notifyNewMessage({
      contexts: [{ mailboxId: "personal", threadId: "t1", role: "to" }],
      senderAddress: "sender@example.com",
      subject: "Hello",
      snippet: "Body",
    });
    expect(sent).toHaveLength(0);

    const self = makeService({
      users,
      mailboxes,
      subscriptions: { u1: [sub("u1-device")] },
    });
    await self.service.notifyNewMessage({
      contexts: [{ mailboxId: "personal", threadId: "t1", role: "to" }],
      senderAddress: "ONE@example.com",
      subject: "Hello",
      snippet: "Body",
    });
    expect(self.sent).toHaveLength(0);
  });

  it("skips mailboxes muted at the group level for that user", async () => {
    const { service, sent } = makeService({
      users,
      mailboxes,
      mailboxStates: { "u1:group": { isMuted: true } },
      subscriptions: { u1: [sub("u1-device")], u2: [sub("u2-device")] },
    });
    await service.notifyNewMessage({
      contexts: [{ mailboxId: "group", threadId: "t2", role: "to" }],
      senderAddress: "sender@example.com",
      subject: "Hello",
      snippet: "Body",
    });
    expect(sent.map((s) => s.endpoint)).toEqual(["u2-device"]);
  });

  it("still notifies a muted group member through another unmuted mailbox", async () => {
    const { service, sent } = makeService({
      users,
      mailboxes,
      mailboxStates: { "u1:group": { isMuted: true } },
      subscriptions: { u1: [sub("u1-device")] },
    });
    const count = await service.notifyNewMessage({
      contexts: [
        { mailboxId: "group", threadId: "t2", role: "to" },
        { mailboxId: "personal", threadId: "t1", role: "to" },
      ],
      senderAddress: "sender@example.com",
      subject: "Hello",
      snippet: "Body",
    });
    expect(count).toBe(1);
    expect(sent[0].payload.url).toBe("/t/t1");
    expect(sent[0].payload.mailbox).toBe("One (one@example.com)");
  });

  it("deletes subscriptions when push answers 404 or 410", async () => {
    const { service, sent, deleted } = makeService({
      users,
      mailboxes,
      subscriptions: { u1: [sub("gone"), sub("ok")] },
      failEndpoints: { gone: 410 },
    });
    const count = await service.notifyNewMessage({
      contexts: [{ mailboxId: "personal", threadId: "t1", role: "to" }],
      senderAddress: "sender@example.com",
      subject: "Hello",
      snippet: "Body",
    });
    expect(count).toBe(1);
    expect(sent.map((s) => s.endpoint)).toEqual(["ok"]);
    expect(deleted).toEqual(["gone"]);
  });

  it("reports failed test deliveries instead of silently succeeding", async () => {
    const { service, deleted } = makeService({
      users,
      mailboxes,
      subscriptions: { u1: [sub("gone"), sub("broken")] },
      failEndpoints: { gone: 410, broken: 500 },
    });
    const result = await service.sendTestNotification("u1");
    expect(result.sent).toBe(0);
    expect(result.failed).toBe(2);
    expect(result.errors).toHaveLength(2);
    expect(deleted).toEqual(["gone"]);
  });
});
