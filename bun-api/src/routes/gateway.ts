import { Elysia } from "elysia";
import { config } from "../config";

export const gatewayRoutes = new Elysia({
  prefix: "/gateway",
  tags: ["Gateway"],
})
  .get(
    "/health",
    async () => {
      try {
        const res = await fetch(`${config.adapter.url}/health`, {
          signal: AbortSignal.timeout(3000),
        });
        return await res.json();
      } catch {
        return { ok: false, gateway_connected: false, error: "Adapter unreachable" };
      }
    },
    {
      detail: { summary: "เช็คสถานะการเชื่อมต่อ LoRa Gateway" },
    }
  );
