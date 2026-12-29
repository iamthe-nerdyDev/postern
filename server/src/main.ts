import { buildContainer, closeContainer } from "./container";
import { createApp } from "./app";
import { Config } from "./config";
import { serve } from "@hono/node-server";

async function main() {
  const config = Config.load();
  const port = config.port;
  const container = await buildContainer(config);

  await container.authService.bootstrapOwner({
    email: config.adminEmail,
    password: config.adminPassword,
    firstName: config.adminFirstName,
  });

  await container.backgroundJobs.start();

  serve({
    fetch: createApp(container).fetch,
    port,
  });

  console.log(`Postern server listening on http://localhost:${port}`);

  const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM"];
  for (const sig of signals) {
    process.on(sig, async () => {
      console.log(`Received ${sig}, shutting down...`);
      container.backgroundJobs.stop();

      await closeContainer(container);
      process.exit(0);
    });
  }
}

main().catch((err) => {
  console.error("Failed to start:", err);
  process.exit(1);
});
