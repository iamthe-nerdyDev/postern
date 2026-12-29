import Redis from "ioredis";

export const LOGIN_RATE_LIMIT = 5;
export const LOGIN_RATE_WINDOW_MS = 15 * 60 * 1000;

export interface LoginRateLimiter {
  isLimited(key: string): Promise<boolean>;
  remaining(key: string): Promise<number>;
  recordFailure(key: string): Promise<void>;
  recordSuccess(key: string): Promise<void>;
  close(): Promise<void>;
}

const KEY_PREFIX = "postern:login-rate:";
const RECORD_FAILURE_SCRIPT = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
return count
`;

export class MemoryLoginRateLimiter implements LoginRateLimiter {
  private readonly attempts = new Map<
    string,
    { count: number; firstAttempt: number }
  >();

  constructor(
    private readonly limit = LOGIN_RATE_LIMIT,
    private readonly windowMs = LOGIN_RATE_WINDOW_MS,
  ) {}

  private activeEntry(
    key: string,
  ): { count: number; firstAttempt: number } | undefined {
    const entry = this.attempts.get(key);
    if (!entry) return undefined;
    if (Date.now() - entry.firstAttempt > this.windowMs) {
      this.attempts.delete(key);
      return undefined;
    }

    return entry;
  }

  async isLimited(key: string): Promise<boolean> {
    return (await this.remaining(key)) <= 0;
  }

  async remaining(key: string): Promise<number> {
    const entry = this.activeEntry(key);
    if (!entry) return this.limit;
    return Math.max(0, this.limit - entry.count);
  }

  async recordFailure(key: string): Promise<void> {
    const entry = this.activeEntry(key);
    if (!entry) {
      this.attempts.set(key, {
        count: 1,
        firstAttempt: Date.now(),
      });

      return;
    }

    entry.count++;
  }

  async recordSuccess(key: string): Promise<void> {
    this.attempts.delete(key);
  }

  async close(): Promise<void> {}
}

type RedisLike = Pick<Redis, "eval" | "get" | "del" | "quit">;

export class RedisLoginRateLimiter implements LoginRateLimiter {
  private readonly fallback: MemoryLoginRateLimiter;
  private warned = false;

  constructor(
    private readonly redis: RedisLike,
    private readonly limit = LOGIN_RATE_LIMIT,
    private readonly windowMs = LOGIN_RATE_WINDOW_MS,
  ) {
    this.fallback = new MemoryLoginRateLimiter(limit, windowMs);
  }

  private redisKey(key: string): string {
    return `${KEY_PREFIX}${key}`;
  }

  private degrade(key: string, operation: string, err: unknown): void {
    if (!this.warned) {
      this.warned = true;
      console.error(
        `[rate-limit] Redis ${operation} failed; falling back to in-memory login limits:`,
        err instanceof Error ? err.message : err,
      );
    }

    void key;
  }

  async isLimited(key: string): Promise<boolean> {
    return (await this.remaining(key)) <= 0;
  }

  async remaining(key: string): Promise<number> {
    try {
      const raw = await this.redis.get(this.redisKey(key));
      const count = raw ? Number(raw) : 0;
      if (!Number.isFinite(count)) return this.limit;
      return Math.max(0, this.limit - count);
    } catch (err) {
      this.degrade(key, "GET", err);
      return this.fallback.remaining(key);
    }
  }

  async recordFailure(key: string): Promise<void> {
    try {
      await this.redis.eval(
        RECORD_FAILURE_SCRIPT,
        1,
        this.redisKey(key),
        String(this.windowMs),
      );
    } catch (err) {
      this.degrade(key, "EVAL", err);
      await this.fallback.recordFailure(key);
    }
  }

  async recordSuccess(key: string): Promise<void> {
    try {
      await this.redis.del(this.redisKey(key));
    } catch (err) {
      this.degrade(key, "DEL", err);
      await this.fallback.recordSuccess(key);
    }
  }

  async close(): Promise<void> {
    try {
      await this.redis.quit();
    } catch {
      // connection may already be closed
    }
  }
}

export function createLoginRateLimiter(
  redisUrl?: string,
  onError?: (err: unknown) => void,
): LoginRateLimiter {
  if (!redisUrl) return new MemoryLoginRateLimiter();

  const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    lazyConnect: false,
  });

  redis.on("error", (err) => {
    if (onError) onError(err);
    else console.error("[rate-limit] Redis connection error:", err.message);
  });

  return new RedisLoginRateLimiter(redis);
}
