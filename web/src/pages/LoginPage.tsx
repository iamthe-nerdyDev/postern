import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  RiEyeLine,
  RiEyeOffLine,
  RiFingerprintLine,
  RiLockLine,
  RiMailLine,
} from "@remixicon/react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { ApiError } from "../lib/api";
import { passkeyErrorMessage, passkeysSupported } from "../lib/passkeys";
import { Button, Input } from "../components/ui";
import { PosternLogo, PosternMark } from "../components/PosternLogo";
import { LoginIllustration } from "../components/EmptyIllustration";
import { ThemeToggle } from "../components/TopBar";

export function LoginPage() {
  const { login, loginWithPasskey } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const passkeysAvailable = passkeysSupported();

  function goAfterLogin(user: { mustChangePassword?: boolean }) {
    navigate(user.mustChangePassword ? "/change-password" : "/");
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const user = await login(email.trim(), password);
      goAfterLogin(user);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Unable to sign in");
    } finally {
      setSubmitting(false);
    }
  }

  async function onPasskey() {
    setPasskeyBusy(true);
    try {
      const user = await loginWithPasskey(email.trim() || undefined);
      goAfterLogin(user);
    } catch (err) {
      toast.error(passkeyErrorMessage(err, "Unable to sign in with a passkey"));
    } finally {
      setPasskeyBusy(false);
    }
  }

  return (
    <div className="relative min-h-dvh overflow-hidden bg-background-secondary-default">
      <div className="absolute end-4 top-4 z-20 sm:end-6 sm:top-6">
        <ThemeToggle />
      </div>

      <div className="relative mx-auto grid min-h-dvh w-full max-w-[1320px] gap-6 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.06fr)_minmax(420px,0.94fr)] lg:gap-8 lg:p-8">
        <aside className="relative hidden flex-col justify-between overflow-hidden rounded-[28px] border border-border-button-default bg-background-primary-default p-10 lg:flex">
          <PosternLogo markClassName="size-7" />

          <div className="relative flex items-center justify-center py-6">
            <LoginIllustration className="max-w-[440px]" />
          </div>

          <div className="relative max-w-md">
            <h1 className="font-display text-display-2-semibold leading-[1.02] text-text-primary">
              Your inbox,
              <br />
              behind your gate.
            </h1>
          </div>
        </aside>

        <main className="flex items-center justify-center py-10 sm:py-12 lg:py-6">
          <div className="w-full max-w-[410px]">
            <div className="mb-5 flex flex-col gap-5 lg:hidden">
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl border border-border-button-default bg-background-primary-default text-text-primary">
                  <PosternMark className="size-4.5" />
                </span>
                <div className="min-w-0">
                  <p className="font-display text-title-3-semibold text-text-primary">
                    Postern
                  </p>
                </div>
              </div>

              <hr className="w-full h-1 border-separator-border" />
            </div>

            <div className="mb-7">
              <h2 className="mt-2 font-display text-display-4-medium text-text-primary">
                Sign in
              </h2>
              <p className="mt-2 text-body-2-regular text-text-secondary">
                Continue with your email and password, or a passkey
              </p>
            </div>

            <form onSubmit={onSubmit} className="flex flex-col gap-4 ">
              <label className="flex flex-col gap-1.5">
                <span className="text-body-2-medium text-text-primary">
                  Email
                </span>
                <div className="relative">
                  <RiMailLine
                    className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-foreground-icon-tertiary"
                    aria-hidden
                  />
                  <Input
                    type="email"
                    autoComplete="username webauthn"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="h-10 ps-9"
                  />
                </div>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-body-2-medium text-text-primary">
                  Password
                </span>
                <div className="relative">
                  <RiLockLine
                    className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-foreground-icon-tertiary"
                    aria-hidden
                  />
                  <Input
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="**********"
                    className="h-10 ps-9 pe-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    className="absolute end-1.5 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-foreground-icon-tertiary transition-colors hover:bg-background-secondary-hover hover:text-foreground-icon-primary"
                  >
                    {showPassword ? (
                      <RiEyeOffLine className="size-4" aria-hidden />
                    ) : (
                      <RiEyeLine className="size-4" aria-hidden />
                    )}
                  </button>
                </div>
              </label>

              <Button
                type="submit"
                className="mt-0.5 h-10 w-full"
                loading={submitting}
              >
                {submitting ? "Signing in…" : "Sign in"}
              </Button>

              {passkeysAvailable ? (
                <>
                  <div className="flex items-center gap-3 text-caption-1-medium uppercase tracking-[0.1em] text-text-tertiary">
                    <span
                      className="h-px flex-1 bg-separator-border"
                      aria-hidden
                    />
                    <span>or</span>
                    <span
                      className="h-px flex-1 bg-separator-border"
                      aria-hidden
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-10 w-full"
                    leadingIcon={RiFingerprintLine}
                    loading={passkeyBusy}
                    onClick={onPasskey}
                  >
                    {passkeyBusy
                      ? "Waiting for passkey…"
                      : "Sign in with a passkey"}
                  </Button>
                </>
              ) : null}
            </form>
          </div>
        </main>
      </div>
    </div>
  );
}
