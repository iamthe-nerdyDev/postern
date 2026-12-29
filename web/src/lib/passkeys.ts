import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  WebAuthnError,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { api, ApiError, type AppUser, type Passkey } from "./api";

export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && browserSupportsWebAuthn();
}

function isCancellation(err: unknown): boolean {
  if (err instanceof WebAuthnError) {
    if (err.code === "ERROR_CEREMONY_ABORTED") return true;
    if (err.name === "NotAllowedError" || err.name === "AbortError") return true;
  }
  if (err instanceof Error) {
    if (err.name === "NotAllowedError" || err.name === "AbortError") return true;
    return /timed out|not allowed|abort/i.test(err.message);
  }
  return false;
}

export function passkeyErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof WebAuthnError) {
    if (err.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") {
      return "This device already has a passkey for your account.";
    }
    if (isCancellation(err)) return "Passkey request was cancelled.";
  }
  if (isCancellation(err)) return "Passkey request was cancelled.";
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export async function signInWithPasskey(email?: string): Promise<AppUser> {
  if (!passkeysSupported()) {
    throw new Error("This browser does not support passkeys.");
  }
  const options = await api.passkeyLoginOptions(email?.trim() || undefined);
  const response = await startAuthentication({
    optionsJSON: options as unknown as PublicKeyCredentialRequestOptionsJSON,
  });
  const { user } = await api.verifyPasskeyLogin(
    response as unknown as Record<string, unknown>,
  );
  return user;
}

export async function registerPasskey(name?: string): Promise<Passkey> {
  if (!passkeysSupported()) {
    throw new Error("This browser does not support passkeys.");
  }
  const options = await api.passkeyRegisterOptions();
  const response = await startRegistration({
    optionsJSON: options as unknown as PublicKeyCredentialCreationOptionsJSON,
  });
  const { passkey } = await api.verifyPasskeyRegistration(
    response as unknown as Record<string, unknown>,
    name?.trim() || undefined,
  );
  return passkey;
}
