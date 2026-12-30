import { AuthError, NotFoundError, ValidationError } from "../../errors";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { type Container } from "../../container";
import { type AppUser } from "../types";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(10),
});

const passkeyRegisterVerifySchema = z.object({
  response: z.record(z.any()),
  name: z.string().max(80).optional(),
});

const passkeyLoginVerifySchema = z.object({
  response: z.record(z.any()),
});

function setSessionCookie(c: any, token: string, container: Container): void {
  c.header("Cache-Control", "no-store");
  setCookie(c, "session_token", token, {
    httpOnly: true,
    secure: container.config.cookieSecure,
    sameSite: "Lax",
    path: "/",
    maxAge: 14 * 24 * 60 * 60,
  });
}

export function authRoutes(container: Container): Hono {
  const app = new Hono();

  // POST /api/auth/login
  app.post("/login", zValidator("json", loginSchema), async (c) => {
    const { email, password } = c.req.valid("json");
    const userAgent = c.req.header("user-agent") || undefined;
    const ip =
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || undefined;

    let user: AppUser | null = null;
    let token: string = "";

    try {
      const result = await container.authService.login({
        email,
        password,
        ip,
        userAgent,
      });

      user = result.user;
      token = result.token;
    } catch (err: any) {
      if (err instanceof AuthError) {
        return c.json(
          {
            error: {
              code: "UNAUTHORIZED",
              message: "Invalid email or password",
            },
          },
          401,
        );
      }
      throw err;
    }

    setSessionCookie(c, token, container);

    return c.json({
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        isActive: user.isActive,
        notifyOnCc: user.notifyOnCc,
      },
    });
  });

  // POST /api/auth/logout
  app.post("/logout", async (c) => {
    const token = getCookie(c, "session_token");
    if (token) await container.authService.logout(token);

    deleteCookie(c, "session_token", { path: "/" });
    return c.json({ ok: true });
  });

  // GET /api/auth/me
  app.get("/me", async (c) => {
    const authService = container.authService;
    const token = getCookie(c, "session_token");
    if (!token) throw new AuthError("Authentication required");

    const user = await authService.getUserFromToken(token);
    if (!user) throw new AuthError("Authentication required");

    return c.json({
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
        isActive: user.isActive,
        notifyOnCc: user.notifyOnCc,
      },
    });
  });

  // GET /api/auth/sessions
  app.get("/sessions", async (c) => {
    const { user, token } = await sessionUser(c);
    const sessions = await container.authService.listSessions(user.id, token);
    c.header("Cache-Control", "no-store");
    return c.json({ sessions });
  });

  // DELETE /api/auth/sessions/:id
  app.delete("/sessions/:id", async (c) => {
    const { user } = await sessionUser(c);
    const revoked = await container.authService.revokeSession(
      user.id,
      c.req.param("id"),
    );

    if (!revoked) throw new NotFoundError("Session not found");
    return c.json({ ok: true });
  });

  // DELETE /api/auth/sessions
  app.delete("/sessions", async (c) => {
    const { user, token } = await sessionUser(c);
    const { revoked } = await container.authService.revokeOtherSessions(
      user.id,
      token,
    );

    return c.json({ ok: true, revoked });
  });

  // POST /api/auth/password
  app.post("/password", zValidator("json", changePasswordSchema), async (c) => {
    const token = getCookie(c, "session_token");
    if (!token) throw new AuthError("Authentication required");

    const user = await container.authService.getUserFromToken(token);
    if (!user) throw new AuthError("Authentication required");

    const { currentPassword, newPassword } = c.req.valid("json");
    await container.authService.changePassword(
      user.id,
      currentPassword,
      newPassword,
    );

    return c.json({ ok: true });
  });

  // POST /api/auth/notify-on-cc
  app.post(
    "/notify-on-cc",
    zValidator("json", z.object({ notifyOnCc: z.boolean() })),
    async (c) => {
      const token = getCookie(c, "session_token");
      if (!token) throw new AuthError("Authentication required");

      const user = await container.authService.getUserFromToken(token);
      if (!user) throw new AuthError("Authentication required");

      const { notifyOnCc } = c.req.valid("json");
      await container.userRepository.setNotifyOnCc(
        user.id,
        notifyOnCc,
        new Date(),
      );

      return c.json({ ok: true, notifyOnCc });
    },
  );

  async function sessionUser(c: any) {
    const token = getCookie(c, "session_token");
    if (!token) throw new AuthError("Authentication required");
    const user = await container.authService.getUserFromToken(token);
    if (!user) throw new AuthError("Authentication required");
    return { user, token };
  }

  app.get("/passkeys", async (c) => {
    const { user } = await sessionUser(c);
    const passkeys = await container.passkeyService.listForUser(user.id);
    return c.json({ passkeys });
  });

  app.post("/passkeys/register/options", async (c) => {
    const { user } = await sessionUser(c);
    const options = await container.passkeyService.startRegistration(user.id);
    return c.json(options);
  });

  app.post(
    "/passkeys/register/verify",
    zValidator("json", passkeyRegisterVerifySchema),
    async (c) => {
      const { user } = await sessionUser(c);
      const { response, name } = c.req.valid("json");
      const passkey = await container.passkeyService.finishRegistration(
        user.id,
        response as any,
        name,
      );
      return c.json({ passkey });
    },
  );

  app.delete("/passkeys/:id", async (c) => {
    const { user } = await sessionUser(c);
    await container.passkeyService.deletePasskey(c.req.param("id"), user.id);
    return c.json({ ok: true });
  });

  app.post("/passkey/login/options", async (c) => {
    let email: string | undefined;
    try {
      const body = (await c.req.json()) as { email?: unknown };
      if (typeof body?.email === "string" && body.email.trim()) {
        if (!z.string().email().safeParse(body.email.trim()).success) {
          throw new ValidationError("Enter a valid email address");
        }
        email = body.email.trim();
      }
    } catch (err) {
      if (err instanceof ValidationError) throw err;
    }

    const options = await container.passkeyService.startLogin(email);
    return c.json(options);
  });

  app.post(
    "/passkey/login/verify",
    zValidator("json", passkeyLoginVerifySchema),
    async (c) => {
      const { response } = c.req.valid("json");
      const userAgent = c.req.header("user-agent") || undefined;
      const ip =
        c.req.header("x-forwarded-for")?.split(",")[0]?.trim() || undefined;

      let result;
      try {
        result = await container.passkeyService.finishLogin(response as any, {
          ip,
          userAgent,
        });
      } catch (err) {
        if (err instanceof AuthError) {
          return c.json(
            {
              error: {
                code: "UNAUTHORIZED",
                message: "Passkey sign-in failed",
              },
            },
            401,
          );
        }
        throw err;
      }

      setSessionCookie(c, result.token, container);
      const user = result.user;
      return c.json({
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          mustChangePassword: user.mustChangePassword,
          isActive: user.isActive,
          notifyOnCc: user.notifyOnCc,
        },
      });
    },
  );

  return app;
}
