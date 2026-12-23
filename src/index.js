import { startHealthServer } from "./health.js";

const server = await startHealthServer();
if (!server) {
  await new Promise(() => {});
}