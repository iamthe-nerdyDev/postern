import { describe, it, expect } from "vitest";
import { RecipientResolver } from "../recipientResolver";

describe("RecipientResolver", () => {
  const mailboxes = [
    "alice@example.com",
    "support@example.com",
    "bob@example.com",
  ];

  it("routes To recipients with role 'to'", () => {
    const result = new RecipientResolver().resolve({
      mailboxAddresses: mailboxes,
      to: ["alice@example.com"],
      cc: [],
    });
    expect(result).toEqual([
      { mailboxAddress: "alice@example.com", role: "to" },
    ]);
  });

  it("routes Cc recipients with role 'cc'", () => {
    const result = new RecipientResolver().resolve({
      mailboxAddresses: mailboxes,
      to: [],
      cc: ["alice@example.com"],
    });
    expect(result).toEqual([
      { mailboxAddress: "alice@example.com", role: "cc" },
    ]);
  });

  it("routes Bcc via envelope recipient when not in To/Cc", () => {
    const result = new RecipientResolver().resolve({
      mailboxAddresses: mailboxes,
      to: ["alice@example.com"],
      cc: [],
      envelopeRecipient: "bob@example.com",
    });
    expect(result).toEqual([
      { mailboxAddress: "alice@example.com", role: "to" },
      { mailboxAddress: "bob@example.com", role: "bcc" },
    ]);
  });

  it("does not Bcc when envelope recipient is already in To/Cc", () => {
    const result = new RecipientResolver().resolve({
      mailboxAddresses: mailboxes,
      to: ["bob@example.com"],
      cc: [],
      envelopeRecipient: "bob@example.com",
    });
    expect(result).toEqual([{ mailboxAddress: "bob@example.com", role: "to" }]);
  });

  it("returns empty when no mailbox matches", () => {
    const result = new RecipientResolver().resolve({
      mailboxAddresses: mailboxes,
      to: ["stranger@example.com"],
      cc: [],
    });
    expect(result).toEqual([]);
  });

  it("is case-insensitive", () => {
    const result = new RecipientResolver().resolve({
      mailboxAddresses: mailboxes,
      to: ["ALICE@EXAMPLE.COM"],
      cc: [],
    });
    expect(result).toEqual([
      { mailboxAddress: "alice@example.com", role: "to" },
    ]);
  });
});
