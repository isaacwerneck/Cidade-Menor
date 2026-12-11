import { createServer } from "node:http";
import { createWorld, loadWorld, saveWorld, tickWorld } from "./simulation/world";
import type { WorldState } from "../../shared/types";

const port = 2567;
let world = loadWorld();

setInterval(() => {
  const steps = world.paused ? 0 : world.speed;
  for (let index = 0; index < steps; index += 1) tickWorld(world);
  if (world.tick % 80 === 0) saveWorld(world);
}, 250);

const server = createServer((request, response) => {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  if (request.method === "GET" && request.url === "/api/world") {
    response.end(JSON.stringify(world));
    return;
  }
  if (request.method === "POST" && request.url === "/api/control") {
    let body = "";
    request.on("data", (chunk) => { body += chunk; });
    request.on("end", () => {
      try {
        const control = JSON.parse(body || "{}") as { action?: string; speed?: number };
        if (control.action === "pause") world.paused = true;
        if (control.action === "resume") world.paused = false;
        if (control.action === "speed") world.speed = ([1, 2, 4, 6].includes(Number(control.speed)) ? Number(control.speed) : 1) as WorldState["speed"];
        if (control.action === "reset") world = createWorld();
        saveWorld(world);
        response.end(JSON.stringify(world));
      } catch {
        response.statusCode = 400;
        response.end(JSON.stringify({ error: "invalid control" }));
      }
    });
    return;
  }
  response.statusCode = 404;
  response.end(JSON.stringify({ error: "not found" }));
});

server.listen(port, "127.0.0.1", () => {
  console.log(`[server] mundo rodando em http://127.0.0.1:${port}`);
  console.log(`[server] dia ${world.day}, tick ${world.tick}`);
});
