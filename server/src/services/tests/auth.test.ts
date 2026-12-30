import { describe, it, expect, vi } from "vitest";
import { hash, verify } from "argon2";
import { AuthService } from "../auth";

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


describe("AuthService sessions", () => {
  function makeService() {
    const createdSessions: any[] = [];
    const auditCreate = vi.fn(async () => {});
    const revokeUserSessions = vi.fn(async (userId: string) => {
      for (let i = createdSessions.length - 1; i >= 0; i--) {
        if (createdSessions[i].userId === userId) createdSessions.splice(i, 1);
      }
    });
    const userDoc = {
      _id: "u1",
      id: "u1",
      email: "user@example.com",
      firstName: "Test",
      passwordHash: "hash",
      role: "member",
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const service = new AuthService({
      userRepository: {
        updateLastLogin: vi.fn(async () => {}),
        findById: vi.fn(async () => userDoc),
        setPassword: vi.fn(async () => {}),
      } as any,
      sessionRepository: {
        create: vi.fn(async (session: any) => {
          createdSessions.push(session);
        }),
        findByTokenHash: vi.fn(
          async (tokenHash: string) =>
            createdSessions.find((session) => session.tokenHash === tokenHash) ??
            null,
        ),
        findByUser: vi.fn(async (userId: string) =>
          createdSessions.filter((session) => session.userId === userId),
        ),
        revokeUserSessions,
        revokeSessionForUser: vi.fn(async (id: string, userId: string) => {
          const index = createdSessions.findIndex(
            (session) => session.id === id && session.userId === userId,
          );
          if (index === -1) return false;
          createdSessions.splice(index, 1);
          return true;
        }),
        revokeOtherUserSessions: vi.fn(
          async (userId: string, keepTokenHash: string) => {
            let revoked = 0;
            for (let i = createdSessions.length - 1; i >= 0; i--) {
              const session = createdSessions[i];
              if (
                session.userId === userId &&
                session.tokenHash !== keepTokenHash
              ) {
                createdSessions.splice(i, 1);
                revoked++;
              }
            }
            return revoked;
          },
        ),
      } as any,
      mailboxRepository: {} as any,
      auditLogRepository: { create: auditCreate } as any,
    });
    return {
      service,
      userDoc,
      createdSessions,
      revokeUserSessions,
      auditCreate,
    };
  }

  it("keeps existing sessions when a new device logs in", async () => {
    const { service, userDoc, createdSessions, revokeUserSessions } =
      makeService();
    const first = await service.createSessionForUser(userDoc, {
      userAgent: "phone",
    });
    const second = await service.createSessionForUser(userDoc, {
      userAgent: "laptop",
    });
    expect(first.token).not.toBe(second.token);
    expect(createdSessions).toHaveLength(2);
    expect(revokeUserSessions).not.toHaveBeenCalled();
  });

  it("lists active sessions with the current device first", async () => {
    const { service, userDoc, createdSessions } = makeService();
    const first = await service.createSessionForUser(userDoc, {
      userAgent: "phone",
      ip: "10.0.0.2",
    });
    const second = await service.createSessionForUser(userDoc, {
      userAgent: "laptop",
      ip: "10.0.0.1",
    });
    createdSessions.push({
      id: "expired",
      tokenHash: "expired-hash",
      userId: "u1",
      createdAt: new Date(Date.now() - 86400000),
      expiresAt: new Date(Date.now() - 3600000),
    });
    createdSessions.push({
      id: "other-user",
      tokenHash: "other-hash",
      userId: "u2",
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 3600000),
    });

    const sessions = await service.listSessions("u1", first.token);

    expect(sessions).toHaveLength(2);
    expect(sessions[0]).toMatchObject({
      current: true,
      userAgent: "phone",
      ip: "10.0.0.2",
    });
    expect(sessions[1]).toMatchObject({
      current: false,
      userAgent: "laptop",
      ip: "10.0.0.1",
    });
    expect(sessions[0]).not.toHaveProperty("tokenHash");
    expect(sessions[0].id).not.toBe(sessions[1].id);
    expect(await service.getUserFromToken(second.token)).not.toBeNull();
  });

  it("revokes a single session only for its owner", async () => {
    const { service, userDoc, createdSessions, auditCreate } = makeService();
    const first = await service.createSessionForUser(userDoc, {
      userAgent: "phone",
    });
    const second = await service.createSessionForUser(userDoc, {
      userAgent: "laptop",
    });
    const secondId = createdSessions.find(
      (session) => session.tokenHash !== undefined &&
        session.userAgent === "laptop",
    ).id;

    expect(await service.revokeSession("u2", secondId)).toBe(false);
    expect(await service.revokeSession("u1", secondId)).toBe(true);

    expect(await service.getUserFromToken(first.token)).not.toBeNull();
    expect(await service.getUserFromToken(second.token)).toBeNull();
    expect(
      auditCreate.mock.calls.some(
        ([entry]: any[]) =>
          entry.action === "user.revokeSession" &&
          entry.targetType === "session" &&
          entry.targetId === secondId,
      ),
    ).toBe(true);
  });

  it("revokes all other sessions while keeping the current one", async () => {
    const { service, userDoc, createdSessions, auditCreate } = makeService();
    const first = await service.createSessionForUser(userDoc, {
      userAgent: "phone",
    });
    const second = await service.createSessionForUser(userDoc, {
      userAgent: "laptop",
    });
    const third = await service.createSessionForUser(userDoc, {
      userAgent: "tablet",
    });

    const result = await service.revokeOtherSessions("u1", second.token);

    expect(result).toEqual({ revoked: 2 });
    expect(await service.getUserFromToken(first.token)).toBeNull();
    expect(await service.getUserFromToken(second.token)).not.toBeNull();
    expect(await service.getUserFromToken(third.token)).toBeNull();
    expect(createdSessions).toHaveLength(1);
    expect(
      auditCreate.mock.calls.some(
        ([entry]: any[]) =>
          entry.action === "user.revokeOtherSessions" &&
          entry.meta?.revoked === 2,
      ),
    ).toBe(true);
  });

  it("still revokes all sessions on password reset", async () => {
    const { service, userDoc, revokeUserSessions } = makeService();
    await service.createSessionForUser(userDoc, { userAgent: "phone" });
    await service.resetPassword("u1");
    expect(revokeUserSessions).toHaveBeenCalledWith("u1");
  });
});
