import { type AppVariables } from "../types";
import { secureHeaders } from "hono/secure-headers";
import { AppError } from "../../errors";
import { Hono } from "hono";

type App = Hono<{
  Variables: AppVariables;
}>;

export function registerErrorHandling(app: App): void {
  app.use("*", secureHeaders({ overwrite: false }));
  app.onError((err, c) => {
    if (err instanceof AppError) {
      return c.json(
        {
          error: {
            code: err.code,
            message: err.message,
          },
        },
        err.statusCode as any,
      );
    }

    console.error("Unhandled error:", err);

    return c.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "Internal server error",
        },
      },
      500,
    );
  });

  app.notFound((c) => {
    return c.json(
      {
        error: {
          code: "NOT_FOUND",
          message: "Route not found",
        },
      },
      404,
    );
  });
}
