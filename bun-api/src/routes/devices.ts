import { Elysia, t } from "elysia";
import { db } from "../db";
import { devices } from "../db/schema";
import { eq } from "drizzle-orm";

export const deviceRoutes = new Elysia({ prefix: "/devices", tags: ["Devices"] })
  .get("/", () => db.select().from(devices), {
    detail: { summary: "ดูอุปกรณ์ทั้งหมด" },
  })

  .get(
    "/:id",
    async ({ params: { id }, error }) => {
      const [dev] = await db.select().from(devices).where(eq(devices.id, id));
      if (!dev) return error(404, { message: "Device not found" });
      return dev;
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "ดูอุปกรณ์ตัวเดียว" },
    }
  )

  .post(
    "/",
    async ({ body }) => {
      const [dev] = await db.insert(devices).values(body).returning();
      return dev;
    },
    {
      body: t.Object({
        name: t.String(),
        devEui: t.String(),
        addrHex: t.String(),
        fport: t.Optional(t.Number({ default: 223 })),
        deviceClass: t.Optional(t.String({ default: "C" })),
        gatewayId: t.Optional(t.String()),
        siteId: t.Optional(t.String({ format: "uuid" })),
        latitude: t.Optional(t.Number()),
        longitude: t.Optional(t.Number()),
      }),
      detail: { summary: "เพิ่มอุปกรณ์ใหม่" },
    }
  )

  .patch(
    "/:id",
    async ({ params: { id }, body, error }) => {
      const [dev] = await db
        .update(devices)
        .set(body)
        .where(eq(devices.id, id))
        .returning();
      if (!dev) return error(404, { message: "Device not found" });
      return dev;
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      body: t.Object({
        name: t.Optional(t.String()),
        devEui: t.Optional(t.String()),
        addrHex: t.Optional(t.String()),
        fport: t.Optional(t.Number()),
        deviceClass: t.Optional(t.String()),
        gatewayId: t.Optional(t.String()),
        siteId: t.Optional(t.String({ format: "uuid" })),
        latitude: t.Optional(t.Number()),
        longitude: t.Optional(t.Number()),
      }),
      detail: { summary: "แก้ไขอุปกรณ์" },
    }
  )

  .delete(
    "/:id",
    async ({ params: { id }, error }) => {
      const [dev] = await db
        .delete(devices)
        .where(eq(devices.id, id))
        .returning();
      if (!dev) return error(404, { message: "Device not found" });
      return { deleted: true };
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "ลบอุปกรณ์" },
    }
  );
