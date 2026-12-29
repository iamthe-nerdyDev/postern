import { defineConfig } from "@hey-api/openapi-ts";

export default defineConfig({
  input: "../openapi.json",
  output: {
    path: "src/client",
    clean: true,
  },
  plugins: [
    {
      name: "@hey-api/typescript",
      comments: false,
    },
    {
      name: "@hey-api/sdk",
      comments: false,
    },
    {
      name: "@hey-api/client-fetch",
      baseUrl: "",
      credentials: "include",
    },
  ],
});
