import { baseLocalPart, slugPart, suggestAvailableLocalPart } from "../address";
import { describe, it, expect } from "vitest";

describe("address generation", () => {
  it("builds firstname.lastname", () => {
    expect(baseLocalPart("Alice", "Smith")).toBe("alice.smith");
  });

  it("uses only the first name when there is no last name", () => {
    expect(baseLocalPart("Alice")).toBe("alice");
  });

  it("strips accents and non-alphanumerics", () => {
    expect(slugPart("José O'Brien")).toBe("jose.o.brien");
  });

  it("collapses spaces to dots", () => {
    expect(baseLocalPart("Mary Jane", "Watson")).toBe("mary.jane.watson");
  });

  it("avoids collisions by appending a number", async () => {
    const taken = new Set(["alice@example.com", "alice2@example.com"]);
    const local = await suggestAvailableLocalPart(
      "alice",
      async (addr) => taken.has(addr),
      "example.com",
    );
    expect(local).toBe("alice3");
  });

  it("returns the base when free", async () => {
    const local = await suggestAvailableLocalPart(
      "bob",
      async () => false,
      "example.com",
    );
    expect(local).toBe("bob");
  });
});
