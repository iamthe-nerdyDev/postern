import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import {
  AuthError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "../errors";
import {
  type PasskeyDocument,
  type PasskeyRepository,
} from "../repositories/passkey";
import { type AuditLogRepository } from "../repositories/auditLog";
import { type UserRepository } from "../repositories/user";
import { type AuthService } from "./auth";
import { randomBytes } from "node:crypto";
import { type Config } from "../config";

const CHALLENGE_TTL_MS = 5 * 60 * 1000;

interface ChallengeEntry {
  kind: "register" | "login";
  userId?: string;
  expiresAt: number;
}

export interface PublicPasskey {
  id: string;
  name: string;
  deviceType?: string;
  backedUp?: boolean;
  transports: string[];
  createdAt: Date;
  lastUsedAt?: Date;
}

export class PasskeyService {
  private readonly challenges = new Map<string, ChallengeEntry>();

  constructor(
    private readonly config: Config,
    private readonly passkeyRepository: PasskeyRepository,
    private readonly userRepository: UserRepository,
    private readonly auditLogRepository: AuditLogRepository,
    private readonly authService: AuthService,
  ) {}

  private rp() {
    const url = new URL(this.config.appUrl);
    return { rpID: url.hostname, origin: url.origin };
  }

  toPublic(passkey: PasskeyDocument): PublicPasskey {
    return {
      id: passkey.id,
      name: passkey.name,
      deviceType: passkey.deviceType,
      backedUp: passkey.backedUp,
      transports: passkey.transports ?? [],
      createdAt: passkey.createdAt,
      lastUsedAt: passkey.lastUsedAt,
    };
  }

  async listForUser(userId: string): Promise<PublicPasskey[]> {
    const passkeys = await this.passkeyRepository.findByUser(userId);
    return passkeys.map((p) => this.toPublic(p));
  }

  async startRegistration(
    userId: string,
  ): Promise<PublicKeyCredentialCreationOptionsJSON> {
    const user = await this.userRepository.findById(userId);
    if (!user) throw new NotFoundError("User not found");

    const passkeys = await this.passkeyRepository.findByUser(userId);
    const { rpID } = this.rp();
    const options = await generateRegistrationOptions({
      rpName: this.config.appName,
      rpID,
      userName: user.email,
      userID: new TextEncoder().encode(user.id),
      userDisplayName: [user.firstName, user.lastName]
        .filter(Boolean)
        .join(" "),
      excludeCredentials: passkeys.map((p) => ({
        id: p.credentialId,
        transports: p.transports,
      })),
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
      },
    });

    this.rememberChallenge(options.challenge, {
      kind: "register",
      userId,
    });

    return options;
  }

  async finishRegistration(
    userId: string,
    response: RegistrationResponseJSON,
    name?: string,
  ): Promise<PublicPasskey> {
    const challenge = this.extractChallenge(response);
    const entry = this.consumeChallenge(challenge);
    if (!entry || entry.kind !== "register" || entry.userId !== userId) {
      throw new ValidationError("Registration challenge expired. Try again.");
    }

    const { rpID, origin } = this.rp();
    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response,
        expectedChallenge: challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: false,
      });
    } catch {
      throw new ValidationError("Passkey registration could not be verified");
    }

    if (!verification.verified || !verification.registrationInfo) {
      throw new ValidationError("Passkey registration could not be verified");
    }

    const existing = await this.passkeyRepository.findByCredentialId(
      verification.registrationInfo.credential.id,
    );

    if (existing) throw new ConflictError("This passkey is already registered");

    const now = new Date();
    const id = randomBytes(16).toString("hex");
    const doc: PasskeyDocument = {
      _id: id,
      id,
      userId,
      credentialId: verification.registrationInfo.credential.id,
      publicKey: Buffer.from(
        verification.registrationInfo.credential.publicKey,
      ).toString("base64url"),
      counter: verification.registrationInfo.credential.counter,
      transports:
        verification.registrationInfo.credential.transports ??
        response.response.transports ??
        [],
      deviceType: verification.registrationInfo.credentialDeviceType,
      backedUp: verification.registrationInfo.credentialBackedUp,
      name: name?.trim().slice(0, 80) || "Passkey",
      createdAt: now,
      updatedAt: now,
    };

    await this.passkeyRepository.create(doc);
    await this.auditLogRepository.create({
      actorUserId: userId,
      action: "passkey.register",
      targetType: "passkey",
      targetId: id,
      meta: { name: doc.name },
    });

    return this.toPublic(doc);
  }

  async startLogin(
    email?: string,
  ): Promise<PublicKeyCredentialRequestOptionsJSON> {
    const { rpID } = this.rp();
    let allowCredentials: { id: string; transports?: string[] }[] | undefined;
    let userId: string | undefined;

    if (email?.trim()) {
      const user = await this.userRepository.findByEmail(email.trim());
      if (!user || !user.isActive) {
        throw new AuthError("No passkey found for that account");
      }

      const passkeys = await this.passkeyRepository.findByUser(user.id);
      if (passkeys.length === 0) {
        throw new AuthError("No passkey found for that account");
      }

      userId = user.id;
      allowCredentials = passkeys.map((p) => ({
        id: p.credentialId,
        transports: p.transports,
      }));
    }

    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials,
      userVerification: "preferred",
    });

    this.rememberChallenge(options.challenge, { kind: "login", userId });
    return options;
  }

  async finishLogin(
    response: AuthenticationResponseJSON,
    meta: { ip?: string; userAgent?: string },
  ): Promise<{
    user: Awaited<ReturnType<AuthService["createSessionForUser"]>>["user"];
    token: string;
  }> {
    const challenge = this.extractChallenge(response);
    const entry = this.consumeChallenge(challenge);
    if (!entry || entry.kind !== "login") {
      throw new AuthError("Passkey sign-in failed");
    }

    const passkey = await this.passkeyRepository.findByCredentialId(
      response.id,
    );

    if (!passkey) {
      throw new AuthError("Passkey sign-in failed");
    }

    if (entry.userId && entry.userId !== passkey.userId) {
      throw new AuthError("Passkey sign-in failed");
    }

    const userDoc = await this.userRepository.findById(passkey.userId);
    if (!userDoc || !userDoc.isActive) {
      throw new AuthError("Passkey sign-in failed");
    }

    const { rpID, origin } = this.rp();
    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: challenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        credential: {
          id: passkey.credentialId,
          publicKey: new Uint8Array(
            Buffer.from(passkey.publicKey, "base64url"),
          ),
          counter: passkey.counter,
          transports: passkey.transports,
        },
        requireUserVerification: false,
      });
    } catch {
      throw new AuthError("Passkey sign-in failed");
    }

    if (!verification.verified) {
      throw new AuthError("Passkey sign-in failed");
    }

    const now = new Date();
    await this.passkeyRepository.updateCounter(
      passkey.id,
      verification.authenticationInfo.newCounter,
      now,
    );

    const result = await this.authService.createSessionForUser(userDoc, {
      ...meta,
      action: "user.login.passkey",
    });

    await this.auditLogRepository.create({
      actorUserId: userDoc.id,
      action: "passkey.login",
      targetType: "passkey",
      targetId: passkey.id,
    });

    return result;
  }

  async deletePasskey(id: string, userId: string): Promise<void> {
    const removed = await this.passkeyRepository.deleteForUser(id, userId);
    if (!removed) throw new NotFoundError("Passkey not found");
    await this.auditLogRepository.create({
      actorUserId: userId,
      action: "passkey.delete",
      targetType: "passkey",
      targetId: id,
    });
  }

  private rememberChallenge(
    challenge: string,
    entry: Omit<ChallengeEntry, "expiresAt">,
  ): void {
    this.pruneChallenges();
    this.challenges.set(challenge, {
      ...entry,
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
    });
  }

  private consumeChallenge(challenge: string): ChallengeEntry | null {
    this.pruneChallenges();
    const entry = this.challenges.get(challenge) ?? null;
    if (!entry) return null;

    this.challenges.delete(challenge);
    return entry;
  }

  private pruneChallenges(): void {
    const now = Date.now();
    for (const [challenge, entry] of this.challenges) {
      if (entry.expiresAt <= now) {
        this.challenges.delete(challenge);
      }
    }
  }

  private extractChallenge(response: {
    response: { clientDataJSON: string };
  }): string {
    try {
      const raw = Buffer.from(
        response.response.clientDataJSON,
        "base64url",
      ).toString("utf8");

      const parsed = JSON.parse(raw) as { challenge?: unknown };
      if (typeof parsed.challenge !== "string" || !parsed.challenge) {
        throw new Error("Missing challenge");
      }

      return parsed.challenge;
    } catch {
      throw new ValidationError("Invalid passkey response");
    }
  }
}
