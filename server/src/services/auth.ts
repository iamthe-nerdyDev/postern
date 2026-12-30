import {
  AuthError,
  NotFoundError,
  ConflictError,
  ValidationError,
} from "../errors";
import { MemoryLoginRateLimiter, type LoginRateLimiter } from "./rateLimiter";
import { UserRepository, type UserDocument } from "../repositories/user";
import { createHmac, randomBytes } from "crypto";
import { AuditLogRepository } from "../repositories/auditLog";
import { MailboxRepository } from "../repositories/mailbox";
import { SessionRepository } from "../repositories/session";
import { hash, verify } from "argon2";
import { User, Role } from "../domain/entities";

const SESSION_TOKEN_BYTES = 32;
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const MIN_PASSWORD_LENGTH = 10;

export function hashSessionToken(token: string): string {
  return createHmac("sha256", "postern-session").update(token).digest("hex");
}

export interface PublicSession {
  id: string;
  current: boolean;
  createdAt: Date;
  expiresAt: Date;
  ip?: string;
  userAgent?: string;
}

export interface AuthServiceDeps {
  userRepository: UserRepository;
  sessionRepository: SessionRepository;
  mailboxRepository: MailboxRepository;
  auditLogRepository: AuditLogRepository;
  loginRateLimiter?: LoginRateLimiter;
}

export class AuthService {
  private readonly userRepository: UserRepository;
  private readonly sessionRepository: SessionRepository;
  private readonly mailboxRepository: MailboxRepository;
  private readonly auditLogRepository: AuditLogRepository;
  private readonly loginRateLimiter: LoginRateLimiter;

  constructor(deps: AuthServiceDeps) {
    this.userRepository = deps.userRepository;
    this.sessionRepository = deps.sessionRepository;
    this.mailboxRepository = deps.mailboxRepository;
    this.auditLogRepository = deps.auditLogRepository;
    this.loginRateLimiter =
      deps.loginRateLimiter ?? new MemoryLoginRateLimiter();
  }

  async bootstrapOwner(props: {
    email: string;
    password: string;
    firstName: string;
  }): Promise<User | null> {
    const existing = await this.userRepository.findByEmail(props.email);
    if (existing) return null;

    const passwordHash = await hash(props.password);
    const id = randomBytes(16).toString("hex");
    const now = new Date();
    const user = new User({
      id,
      email: props.email,
      firstName: props.firstName,
      passwordHash,
      role: "owner",
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });

    await this.userRepository.insertOne(user as any);

    const mailboxId = randomBytes(16).toString("hex");
    await this.mailboxRepository.insertOne({
      _id: mailboxId,
      id: mailboxId,
      address: props.email,
      type: "personal",
      ownerUserId: id,
      memberUserIds: [id],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    } as any);

    await this.auditLogRepository.create({
      actorUserId: id,
      action: "owner.bootstrap",
      targetType: "user",
      targetId: id,
    });

    return user;
  }

  async login(props: {
    email: string;
    password: string;
    ip?: string;
    userAgent?: string;
  }): Promise<{ user: User; token: string }> {
    const email = props.email.toLowerCase();
    const key = `${props.ip ?? "unknown"}:${email}`;

    if (await this.loginRateLimiter.isLimited(key)) {
      await this.loginRateLimiter.recordFailure(key);
      throw new AuthError("Invalid email or password");
    }

    const userDoc = await this.userRepository.findByEmail(email);
    if (!userDoc || !userDoc.isActive) {
      await this.loginRateLimiter.recordFailure(key);
      throw new AuthError("Invalid email or password");
    }

    const valid = await verify(userDoc.passwordHash, props.password);
    if (!valid) {
      await this.loginRateLimiter.recordFailure(key);
      throw new AuthError("Invalid email or password");
    }

    await this.loginRateLimiter.recordSuccess(key);

    return this.createSessionForUser(userDoc, {
      ip: props.ip,
      userAgent: props.userAgent,
      action: "user.login",
    });
  }

  async createSessionForUser(
    userDoc: UserDocument,
    props: {
      ip?: string;
      userAgent?: string;
      action?: string;
    } = {},
  ): Promise<{ user: User; token: string }> {
    const token = randomBytes(SESSION_TOKEN_BYTES).toString("hex");
    const tokenHash = hashSessionToken(token);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    await this.sessionRepository.create({
      _id: randomBytes(16).toString("hex"),
      id: randomBytes(16).toString("hex"),
      tokenHash,
      userId: userDoc.id,
      expiresAt,
      ip: props.ip,
      userAgent: props.userAgent,
      createdAt: new Date(),
    } as any);

    await this.userRepository.updateLastLogin(userDoc.id, new Date());
    await this.auditLogRepository.create({
      actorUserId: userDoc.id,
      action: props.action ?? "user.login",
      targetType: "user",
      targetId: userDoc.id,
    });

    const user = new User({
      id: userDoc.id,
      email: userDoc.email,
      firstName: userDoc.firstName,
      lastName: userDoc.lastName,
      passwordHash: userDoc.passwordHash,
      role: userDoc.role as Role,
      mustChangePassword: userDoc.mustChangePassword,
      isActive: userDoc.isActive,
      createdBy: userDoc.createdBy,
      lastLoginAt: new Date(),
      notifyOnCc: userDoc.notifyOnCc,
      createdAt: userDoc.createdAt,
      updatedAt: userDoc.updatedAt,
    });

    return { user, token };
  }

  async logout(token: string): Promise<void> {
    const tokenHash = hashSessionToken(token);
    await this.sessionRepository.revokeSession(tokenHash);
  }

  async listSessions(
    userId: string,
    currentToken: string,
  ): Promise<PublicSession[]> {
    const now = new Date();
    const currentHash = hashSessionToken(currentToken);
    const sessions = await this.sessionRepository.findByUser(userId);

    return sessions
      .filter((session) => session.expiresAt > now)
      .map((session) => ({
        id: session.id || String(session._id),
        current: session.tokenHash === currentHash,
        createdAt: session.createdAt,
        expiresAt: session.expiresAt,
        ip: session.ip,
        userAgent: session.userAgent,
      }))
      .sort(
        (a, b) =>
          Number(b.current) - Number(a.current) ||
          b.createdAt.getTime() - a.createdAt.getTime(),
      );
  }

  async revokeSession(userId: string, sessionId: string): Promise<boolean> {
    const revoked = await this.sessionRepository.revokeSessionForUser(
      sessionId,
      userId,
    );
    if (!revoked) return false;

    await this.auditLogRepository.create({
      actorUserId: userId,
      action: "user.revokeSession",
      targetType: "session",
      targetId: sessionId,
    });

    return true;
  }

  async revokeOtherSessions(
    userId: string,
    currentToken: string,
  ): Promise<{ revoked: number }> {
    const currentHash = hashSessionToken(currentToken);
    const revoked = await this.sessionRepository.revokeOtherUserSessions(
      userId,
      currentHash,
    );

    await this.auditLogRepository.create({
      actorUserId: userId,
      action: "user.revokeOtherSessions",
      targetType: "user",
      targetId: userId,
      meta: { revoked },
    });

    return { revoked };
  }

  async getUserFromToken(token: string): Promise<User | null> {
    const tokenHash = hashSessionToken(token);
    const session = await this.sessionRepository.findByTokenHash(tokenHash);
    if (!session || session.expiresAt < new Date()) return null;

    const userDoc = await this.userRepository.findById(session.userId);
    if (!userDoc || !userDoc.isActive) return null;

    return new User({
      id: userDoc.id,
      email: userDoc.email,
      firstName: userDoc.firstName,
      lastName: userDoc.lastName,
      passwordHash: userDoc.passwordHash,
      role: userDoc.role as Role,
      mustChangePassword: userDoc.mustChangePassword,
      isActive: userDoc.isActive,
      createdBy: userDoc.createdBy,
      lastLoginAt: userDoc.lastLoginAt,
      notifyOnCc: userDoc.notifyOnCc,
      createdAt: userDoc.createdAt,
      updatedAt: userDoc.updatedAt,
    });
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      throw new ValidationError(
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      );
    }

    const userDoc = await this.userRepository.findById(userId);
    if (!userDoc) throw new NotFoundError();

    const valid = await verify(userDoc.passwordHash, currentPassword);
    if (!valid) throw new AuthError("Invalid current password");

    const passwordHash = await hash(newPassword);
    await this.userRepository.setPassword(userId, passwordHash, new Date());

    await this.sessionRepository.revokeUserSessions(userId);
    await this.auditLogRepository.create({
      actorUserId: userId,
      action: "user.changePassword",
      targetType: "user",
      targetId: userId,
    });
  }

  async forceChangePassword(
    userId: string,
    newPassword: string,
  ): Promise<void> {
    await this.changePassword(userId, "", newPassword);
  }

  async createUser(props: {
    email: string;
    password: string;
    firstName: string;
    lastName?: string;
    role?: Role;
    createdBy: string;
    sendLoginDetails?: boolean;
    loginDetailsEmail?: string;
    mustChangePassword?: boolean;
  }): Promise<User> {
    if (await this.userRepository.emailExists(props.email)) {
      throw new ConflictError("Email address is already in use");
    }

    if (props.password.length < MIN_PASSWORD_LENGTH) {
      throw new ValidationError(
        `Password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      );
    }

    const passwordHash = await hash(props.password);
    const id = randomBytes(16).toString("hex");
    const now = new Date();
    const user = new User({
      id,
      email: props.email,
      firstName: props.firstName,
      lastName: props.lastName,
      passwordHash,
      role: props.role ?? "member",
      mustChangePassword: props.mustChangePassword ?? true,
      isActive: true,
      createdBy: props.createdBy,
      createdAt: now,
      updatedAt: now,
    });

    await this.userRepository.insertOne(user as any);

    const mailboxId = randomBytes(16).toString("hex");
    await this.mailboxRepository.insertOne({
      _id: mailboxId,
      id: mailboxId,
      address: props.email,
      type: "personal",
      ownerUserId: id,
      memberUserIds: [id],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    } as any);

    await this.auditLogRepository.create({
      actorUserId: props.createdBy,
      action: "user.create",
      targetType: "user",
      targetId: id,
      meta: {
        email: props.email,
        role: user.role,
      },
    });

    return user;
  }

  async resetPassword(
    userId: string,
    newPassword?: string,
  ): Promise<{ password?: string }> {
    const userDoc = await this.userRepository.findById(userId);
    if (!userDoc) throw new NotFoundError();

    const password = newPassword ?? randomPassword();
    const passwordHash = await hash(password);
    await this.userRepository.setPassword(userId, passwordHash, new Date());
    await this.sessionRepository.revokeUserSessions(userId);
    await this.auditLogRepository.create({
      actorUserId: userId,
      action: "user.resetPassword",
      targetType: "user",
      targetId: userId,
    });

    return { password };
  }

  async setActive(userId: string, active: boolean): Promise<void> {
    const userDoc = await this.userRepository.findById(userId);
    if (!userDoc) throw new NotFoundError();

    await this.userRepository.setActive(userId, active, new Date());
    if (!active) await this.sessionRepository.revokeUserSessions(userId);

    await this.auditLogRepository.create({
      actorUserId: userId,
      action: active ? "user.reactivate" : "user.deactivate",
      targetType: "user",
      targetId: userId,
    });
  }
}

function randomPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let result = "";
  for (let i = 0; i < 16; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }

  return result;
}
