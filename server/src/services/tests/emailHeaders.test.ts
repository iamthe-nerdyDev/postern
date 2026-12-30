import { getHeader, parseMessageIds } from "../emailHeaders";
import { describe, it, expect } from "vitest";

describe("emailHeaders", () => {
  it("reads headers case-insensitively", () => {
    expect(getHeader({ "MeSsAgE-Id": "<a@example.com>" }, "message-id")).toBe(
      "<a@example.com>",
    );
  });

  it("normalizes space-separated message ids", () => {
    expect(parseMessageIds("<a@example.com> <b@example.com>")).toEqual([
      "a@example.com",
      "b@example.com",
    ]);
  });

  it("normalizes arrays and JSON-stringified arrays", () => {
    expect(parseMessageIds('["<a@example.com>", "<b@example.com>"]')).toEqual([
      "a@example.com",
      "b@example.com",
    ]);
    expect(parseMessageIds(["<a@example.com>", "b@example.com"])).toEqual([
      "a@example.com",
      "b@example.com",
    ]);
  });

  it("deduplicates ids", () => {
    expect(parseMessageIds("<a@example.com> a@example.com")).toEqual([
      "a@example.com",
    ]);
  });
});
