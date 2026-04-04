import { Elysia, t } from "elysia";
import { db } from "../db";
import { schedules } from "../db/schema";
import { eq } from "drizzle-orm";

export const scheduleRoutes = new Elysia({
  prefix: "/schedules",
  tags: ["Schedules"],
})
  .get("/", () => db.select().from(schedules), {
    detail: { summary: "ดู schedules ทั้งหมด" },
  })

  .post(
    "/",
    async ({ body }) => {
      const [schedule] = await db.insert(schedules).values(body).returning();
      return schedule;
    },
    {
      body: t.Object({
        name: t.String(),
        action: t.Union([
          t.Literal("on"),
          t.Literal("on100"),
          t.Literal("off"),
          t.Literal("dim"),
        ]),
        value: t.Optional(t.Number({ minimum: 0, maximum: 100 })),
        time: t.String({ pattern: "^\\d{2}:\\d{2}$" }),
        days: t.String(),
        enabled: t.Optional(t.Boolean({ default: true })),
        deviceId: t.Optional(t.String({ format: "uuid" })),
        groupId: t.Optional(t.String({ format: "uuid" })),
        siteId: t.Optional(t.String({ format: "uuid" })),
      }),
      detail: { summary: "สร้าง schedule (ตั้งเวลา)" },
    }
  )

  .patch(
    "/:id",
    async ({ params: { id }, body, error }) => {
      const [schedule] = await db
        .update(schedules)
        .set(body)
        .where(eq(schedules.id, id))
        .returning();
      if (!schedule) return error(404, { message: "Schedule not found" });
      return schedule;
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      body: t.Object({
        name: t.Optional(t.String()),
        action: t.Optional(
          t.Union([
            t.Literal("on"),
            t.Literal("on100"),
            t.Literal("off"),
            t.Literal("dim"),
          ])
        ),
        value: t.Optional(t.Number({ minimum: 0, maximum: 100 })),
        time: t.Optional(t.String({ pattern: "^\\d{2}:\\d{2}$" })),
        days: t.Optional(t.String()),
        enabled: t.Optional(t.Boolean()),
        deviceId: t.Optional(t.String({ format: "uuid" })),
        groupId: t.Optional(t.String({ format: "uuid" })),
      }),
      detail: { summary: "แก้ไข schedule / toggle เปิดปิด" },
    }
  )

  .delete(
    "/:id",
    async ({ params: { id }, error }) => {
      const [schedule] = await db
        .delete(schedules)
        .where(eq(schedules.id, id))
        .returning();
      if (!schedule) return error(404, { message: "Schedule not found" });
      return { deleted: true };
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "ลบ schedule" },
    }
  );
