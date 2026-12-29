import { type AppVariables } from "../types";
import { createMiddleware } from "hono/factory";
import { getCookie } from "hono/cookie";
import { AuthError } from "../../errors";

export function authMiddleware(container: {
  authService: {
    getUserFromToken: (token: string) => Promise<any | null>;
  };
}) {
  return createMiddleware<{ Variables: AppVariables }>(async (c, next) => {
    const cookie = getCookie(c, "session_token");
    if (!cookie) throw new AuthError("Authentication required");

    const token = cookie;
    const user = await container.authService.getUserFromToken(token);
    if (!user) throw new AuthError("Authentication required");

    c.set("sessionToken", token);
    c.set("user", {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      isActive: user.isActive,
      notifyOnCc: user.notifyOnCc,
    });

    await next();
  });
}
