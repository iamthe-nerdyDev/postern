import { describe, it, expect } from "vitest";
import { createHmac } from "crypto";
import { Resend } from "resend";

function sign(
  secret: string,
  id: string,
  timestamp: string,
  payload: string,
): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const signed = `${id}.${timestamp}.${payload}`;
  const digest = createHmac("sha256", key).update(signed).digest("base64");
  return `v1,${digest}`;
}

describe("webhook signature verification", () => {
  const secret =
    "whsec_" +
    Buffer.from("super-secret-signing-key-32bytes!!").toString("base64");
  const resend = new Resend("re_test");

  it("accepts a correctly signed payload", () => {
    const id = "msg_1";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const payload = JSON.stringify({
      type: "email.received",
      data: { email_id: "abc" },
    });
    const signature = sign(secret, id, timestamp, payload);

    const verified = resend.webhooks.verify({
      payload,
      headers: { id, timestamp, signature },
      webhookSecret: secret,
    });

    expect(verified.type).toBe("email.received");
  });

  it("rejects a tampered payload", () => {
    const id = "msg_2";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const payload = JSON.stringify({
      type: "email.received",
      data: { email_id: "abc" },
    });
    const signature = sign(secret, id, timestamp, payload);
    const tampered = JSON.stringify({
      type: "email.received",
      data: { email_id: "evil" },
    });

    expect(() =>
      resend.webhooks.verify({
        payload: tampered,
        headers: { id, timestamp, signature },
        webhookSecret: secret,
      }),
    ).toThrow();
  });

  it("rejects a wrong secret", () => {
    const id = "msg_3";
    const timestamp = String(Math.floor(Date.now() / 1000));
    const payload = JSON.stringify({ type: "email.received", data: {} });
    const signature = sign(
      "whsec_" +
        Buffer.from("a-different-secret-value-32bytes!!").toString("base64"),
      id,
      timestamp,
      payload,
    );

    expect(() =>
      resend.webhooks.verify({
        payload,
        headers: { id, timestamp, signature },
        webhookSecret: secret,
      }),
    ).toThrow();
  });
});
