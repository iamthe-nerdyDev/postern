import { describe, it, expect } from "vitest";
import { SendingService } from "../sending";

function makeService(providerSend: () => Promise<{ id: string }>) {
  const threads = new Map<string, any>();
  const messages: any[] = [];
  const states: any[] = [];
  const updates: any[] = [];

  const service = new SendingService({
    emailProvider: { send: providerSend } as any,
    messageRepository: {
      async insertOne(doc: any) {
        messages.push(doc);
      },
    } as any,
    threadRepository: {
      async findById(id: string) {
        return threads.get(id) ?? null;
      },
      async insertOne(doc: any) {
        threads.set(doc.id, doc);
      },
      async updateLastMessage(id: string, update: any) {
        updates.push({ id, update });
        const thread = threads.get(id);
        if (thread) Object.assign(thread, update);
      },
    } as any,
    threadStateRepository: {
      async upsert(userId: string, threadId: string, patch: any) {
        states.push({ userId, threadId, patch });
      },
    } as any,
    mailboxRepository: {
      async findPersonalByOwner() {
        return [{ id: "mb1" }];
      },
      async findById() {
        return { id: "mb1", type: "personal", ownerUserId: "u1" };
      },
    } as any,
    userRepository: {
      async findById() {
        return { isActive: true, email: "a@example.com", displayName: "A" };
      },
    } as any,
  });

  return { service, threads, messages, states, updates };
}

const baseParams = {
  mailboxId: "mb1",
  to: ["b@example.com"],
  subject: "Hello",
  html: "<p>Hi</p>",
};

describe("SendingService", () => {
  it("sends a new message and creates the thread after provider success", async () => {
    const { service, threads, messages, updates, states } = makeService(
      async () => ({ id: "re_1" }),
    );
    const result = await service.sendNewMessage("u1", baseParams);
    expect(result.resendEmailId).toBe("re_1");
    expect(threads.size).toBe(1);
    expect(threads.get(result.threadId)?.messageCount).toBe(1);
    expect(messages).toHaveLength(1);
    expect(messages[0].status).toBe("sent");
    expect(updates).toHaveLength(1);
    expect(states).toHaveLength(1);
    expect(states[0].patch.isRead).toBe(true);
  });

  it("records a failed immediate send as one thread with a failed message", async () => {
    const { service, threads, messages } = makeService(async () => {
      throw new Error("provider rejected");
    });
    await expect(service.sendNewMessage("u1", baseParams)).rejects.toThrow(
      "provider rejected",
    );
    expect(threads.size).toBe(1);
    expect(threads.get([...threads.keys()][0])?.messageCount).toBe(1);
    expect(messages).toHaveLength(1);
    expect(messages[0].status).toBe("failed");
    expect(messages[0].statusReason).toBe("provider rejected");
  });

  it("does not create a thread for failed scheduled attempts", async () => {
    const { service, threads, messages } = makeService(async () => {
      throw new Error("provider rejected");
    });
    await expect(
      service.sendNewMessage("u1", { ...baseParams, recordFailure: false }),
    ).rejects.toThrow("provider rejected");
    expect(threads.size).toBe(0);
    expect(messages).toHaveLength(0);
  });
});
