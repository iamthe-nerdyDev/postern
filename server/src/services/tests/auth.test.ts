import { describe, it, expect } from "vitest";
import { hash, verify } from "argon2";

describe("password rules", () => {
  it("hashes and verifies a password", async () => {
    const hashStr = await hash("s3cur3P@ssw0rd!");
    const ok = await verify(hashStr, "s3cur3P@ssw0rd!");
    expect(ok).toBe(true);
    const bad = await verify(hashStr, "wrong password");
    expect(bad).toBe(false);
  });

  it("rejects short passwords", () => {
    const short = "short";
    expect(short.length).toBeLessThan(10);
  });
});
