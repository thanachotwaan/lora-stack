import { Elysia } from "elysia";
import { swagger } from "@elysiajs/swagger";
import { cors } from "@elysiajs/cors";
import { deviceRoutes } from "./src/routes/devices";
import { commandRoutes } from "./src/routes/commands";
import { eventRoutes } from "./src/routes/events";
import { gatewayRoutes } from "./src/routes/gateway";
import { groupRoutes } from "./src/routes/groups";
import { scheduleRoutes } from "./src/routes/schedules";
import { siteRoutes } from "./src/routes/sites";
import { reportRoutes } from "./src/routes/reports";
import { startScheduler } from "./src/scheduler";

const app = new Elysia({ prefix: "/api" })
  .use(cors())
  .use(
    swagger({
      path: "/docs",
      documentation: {
        info: {
          title: "SmartCity LoRa API (Bun)",
          description: "REST API สำหรับควบคุมโคมไฟถนนผ่าน LoRa",
          version: "1.0.0",
        },
        tags: [
          { name: "Devices", description: "จัดการอุปกรณ์" },
          { name: "Commands", description: "สั่งเปิด/ปิด/หรี่ไฟ" },
          { name: "Events", description: "ดู events/telemetry" },
          { name: "Gateway", description: "สถานะ LoRa Gateway" },
          { name: "Groups", description: "จัดการกลุ่มอุปกรณ์" },
          { name: "Schedules", description: "ตั้งเวลาเปิด/ปิด/หรี่ไฟ" },
          { name: "Sites", description: "จัดการสถานที่ติดตั้ง" },
          { name: "Reports", description: "รายงานและสถิติ" },
        ],
      },
    })
  )
  .use(deviceRoutes)
  .use(commandRoutes)
  .use(eventRoutes)
  .use(gatewayRoutes)
  .use(groupRoutes)
  .use(scheduleRoutes)
  .use(siteRoutes)
  .use(reportRoutes)
  .listen(3001);

startScheduler();

console.log(`🚀 Bun API running at http://localhost:${app.server!.port}`);
console.log(`📄 Swagger UI: http://localhost:${app.server!.port}/api/docs`);
