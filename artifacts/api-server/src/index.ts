import app from "./app";
import { logger } from "./lib/logger";
import { ensureAdminSeeded } from "./lib/auth";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

// Fail fast if the JWT secret is missing rather than at first login.
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 16) {
  throw new Error(
    "JWT_SECRET environment variable must be set (min 16 chars). " +
      "Generate one with: openssl rand -hex 32",
  );
}

ensureAdminSeeded()
  .catch((err) => {
    logger.error({ err }, "Failed to seed admin account");
  })
  .finally(() => {
    app.listen(port, (err) => {
      if (err) {
        logger.error({ err }, "Error listening on port");
        process.exit(1);
      }

      logger.info({ port }, "Server listening");
    });
  });
