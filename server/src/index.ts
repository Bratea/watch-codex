import cors from "@fastify/cors";
import Fastify from "fastify";
import { loadConfig } from "./config.js";
import { SQLiteStore } from "./db.js";
import { registerRoutes } from "./routes.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const store = await SQLiteStore.open(config.databasePath);
  const app = Fastify({
    logger: true,
    bodyLimit: 256 * 1024
  });

  await app.register(cors, { origin: false });

  app.setErrorHandler(async (error, _request, reply) => {
    app.log.error(error);
    if (error.validation) {
      return reply.code(400).send({ error: "invalid_payload" });
    }
    return reply.code(500).send({ error: "internal_error" });
  });

  registerRoutes(app, store, {
    serverUploadToken: config.serverUploadToken,
    watchReadToken: config.watchReadToken
  });

  const close = async () => {
    await app.close();
    store.close();
  };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);

  await app.listen({ host: config.host, port: config.port });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
