import { buildApp } from "./app.js";

const port = Number(process.env["PORT"] ?? 4000);

const app = buildApp({ logger: true });

app
  .listen({ port, host: "0.0.0.0" })
  .then(() => {
    app.log.info(`webOS Tide server listening on :${port}`);
  })
  .catch((err: unknown) => {
    app.log.error(err);
    process.exit(1);
  });
