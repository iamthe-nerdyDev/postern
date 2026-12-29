import { describe, it, expect, vi } from "vitest";
import RedisMock from "ioredis-mock";
import {
  MemoryLoginRateLimiter,
  RedisLoginRateLimiter,
  createLoginRateLimiter,
} from "../rateLimiter";

describe("login rate limiter", () => {
  it("blocks after the configured number of failures and resets on success", async () => {
    const limiter = new MemoryLoginRateLimiter(5, 60_000);
    expect(await limiter.remaining("ip:user@example.com")).toBe(5);
    expect(await limiter.isLimited("ip:user@example.com")).toBe(false);

    for (let i = 0; i < 5; i++) {
      await limiter.recordFailure("ip:user@example.com");
      expect(await limiter.remaining("ip:user@example.com")).toBe(4 - i);
    }
    expect(await limiter.isLimited("ip:user@example.com")).toBe(true);

    await limiter.recordFailure("ip:user@example.com");
    expect(await limiter.remaining("ip:user@example.com")).toBe(0);

    await limiter.recordSuccess("ip:user@example.com");
    expect(await limiter.isLimited("ip:user@example.com")).toBe(false);
    expect(await limiter.remaining("ip:user@example.com")).toBe(5);
  });

  it("isolates keys and lets the window expire", async () => {
    const limiter = new MemoryLoginRateLimiter(1, 30);
    await limiter.recordFailure("a");
    expect(await limiter.isLimited("a")).toBe(true);
    expect(await limiter.isLimited("b")).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await limiter.isLimited("a")).toBe(false);
  });

  it("stores counters in Redis with the shared key prefix", async () => {
    const redis = new RedisMock();
    const limiter = new RedisLoginRateLimiter(redis as any, 2, 60_000);

    await limiter.recordFailure("ip:user@example.com");
    expect(await limiter.remaining("ip:user@example.com")).toBe(1);
    expect(
      await redis.get("postern:login-rate:ip:user@example.com"),
    ).toBe("1");
    expect(await redis.pttl("postern:login-rate:ip:user@example.com")).toBeGreaterThan(0);

    await limiter.recordFailure("ip:user@example.com");
    expect(await limiter.isLimited("ip:user@example.com")).toBe(true);

    await limiter.recordSuccess("ip:user@example.com");
    expect(await limiter.isLimited("ip:user@example.com")).toBe(false);
    await limiter.close();
  });

  it("shares limits across separate Redis-backed instances", async () => {
    const redis = new RedisMock();
    const a = new RedisLoginRateLimiter(redis as any, 2, 60_000);
    const b = new RedisLoginRateLimiter(redis as any, 2, 60_000);

    await a.recordFailure("shared");
    await b.recordFailure("shared");
    expect(await a.isLimited("shared")).toBe(true);
    expect(await b.isLimited("shared")).toBe(true);
  });

  it("falls back to in-memory limits when Redis errors", async () => {
    const redis = {
      eval: vi.fn(async () => {
        throw new Error("down");
      }),
      get: vi.fn(async () => {
        throw new Error("down");
      }),
      del: vi.fn(async () => {
        throw new Error("down");
      }),
      quit: vi.fn(async () => "OK"),
    };
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const limiter = new RedisLoginRateLimiter(redis as any, 1, 60_000);
    await limiter.recordFailure("key");
    expect(await limiter.isLimited("key")).toBe(true);
    await limiter.recordSuccess("key");
    expect(await limiter.isLimited("key")).toBe(false);
    errorSpy.mockRestore();
  });

  it("creates an in-memory limiter when no Redis URL is configured", async () => {
    const limiter = createLoginRateLimiter(undefined);
    await limiter.recordFailure("k");
    expect(await limiter.remaining("k")).toBe(4);
    await limiter.close();
  });
});
