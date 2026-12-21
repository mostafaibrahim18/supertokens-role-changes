import express from "express";
import { errorHandler, middleware } from "supertokens-node/framework/express";
import { coreCallCounter } from "./coreCounter.js";
import { env, initSuperTokens } from "./supertokens.js";
import { adminRouter } from "./routes/admin.js";
import { projectsRouter } from "./routes/projects.js";
import { maxAgeRouter } from "./fixes/maxAge.js";
import { readFromCoreRouter } from "./fixes/readFromCore.js";
import { revokeRouter } from "./fixes/revoke.js";

initSuperTokens();

const app = express();

// Must come first so every Core call made for this request is counted.
app.use(coreCallCounter);
app.use(middleware());
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});
app.use(adminRouter);
app.use(projectsRouter);
app.use(maxAgeRouter);
app.use(readFromCoreRouter);
app.use(revokeRouter);

app.use(errorHandler());
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "internal error" });
});

app.listen(env.apiPort, () => {
  console.log(`API on ${env.apiDomain} (Core: ${env.coreUri})`);
});
