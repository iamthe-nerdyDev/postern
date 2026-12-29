import { describe, it, expect } from "vitest";
import { ThreadingService } from "../threading";

describe("ThreadingService", () => {
  const svc = new ThreadingService();

  describe("normalizeSubject", () => {
    it("lowercases and trims", () => {
      expect(svc.normalizeSubject("  Hello World  ")).toBe("hello world");
    });
    it("strips repeated re: prefixes", () => {
      expect(svc.normalizeSubject("Re: Re: Fwd: Hello")).toBe("hello");
    });
    it("strips fw: and fwd:", () => {
      expect(svc.normalizeSubject("FW: meeting")).toBe("meeting");
      expect(svc.normalizeSubject("Fwd: Re: notes")).toBe("notes");
    });
  });

  describe("findThread", () => {
    const threads = [
      {
        id: "t1",
        normalizedSubject: "hello",
        participants: ["alice@example.com", "bob@example.com"],
        rfcMessageIds: ["<m1@example.com>"],
        lastMessageAt: new Date("2026-01-01"),
      },
    ];

    it("matches by In-Reply-To rfcMessageId", () => {
      const id = svc.findThread(
        threads,
        {
          inReplyTo: "<m1@example.com>",
          references: [],
          from: { address: "carol@example.com" },
          to: [{ address: "alice@example.com" }],
          cc: [],
          subject: "hello",
        },
        new Date("2026-01-15"),
      );
      expect(id).toBe("t1");
    });

    it("matches by a References id", () => {
      const id = svc.findThread(
        threads,
        {
          inReplyTo: undefined,
          references: ["<m1@example.com>"],
          from: { address: "carol@example.com" },
          to: [{ address: "alice@example.com" }],
          cc: [],
          subject: "hello",
        },
        new Date("2026-01-15"),
      );
      expect(id).toBe("t1");
    });

    it("matches by normalized subject + shared participant within 30 days", () => {
      const id = svc.findThread(
        threads,
        {
          inReplyTo: undefined,
          references: [],
          from: { address: "bob@example.com" },
          to: [{ address: "carol@example.com" }],
          cc: [],
          subject: "Re: hello",
        },
        new Date("2026-01-15"),
      );
      expect(id).toBe("t1");
    });

    it("does not match when older than 30 days", () => {
      const id = svc.findThread(
        threads,
        {
          inReplyTo: undefined,
          references: [],
          from: { address: "bob@example.com" },
          to: [{ address: "carol@example.com" }],
          cc: [],
          subject: "hello",
        },
        new Date("2026-02-15"),
      ); // 45 days later
      expect(id).toBeNull();
    });

    it("does not match when no shared participant", () => {
      const id = svc.findThread(
        threads,
        {
          inReplyTo: undefined,
          references: [],
          from: { address: "carol@example.com" },
          to: [{ address: "dave@example.com" }],
          cc: [],
          subject: "hello",
        },
        new Date("2026-01-15"),
      );
      expect(id).toBeNull();
    });

    it("returns null to create a new thread", () => {
      const id = svc.findThread(
        threads,
        {
          inReplyTo: undefined,
          references: [],
          from: { address: "carol@example.com" },
          to: [{ address: "dave@example.com" }],
          cc: [],
          subject: "completely different",
        },
        new Date("2026-01-15"),
      );
      expect(id).toBeNull();
    });
  });

  describe("participantsOf", () => {
    it("deduplicates and lowercases addresses", () => {
      const out = svc.participantsOf([
        { address: "Alice@Example.COM" },
        { address: "alice@example.com" },
        { address: "BOB@example.com" },
      ]);
      expect(out).toEqual(["alice@example.com", "bob@example.com"]);
    });
  });
});
