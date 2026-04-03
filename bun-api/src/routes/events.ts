import { Elysia, t } from "elysia";
import { db } from "../db";
import { events } from "../db/schema";
import { eq, desc } from "drizzle-orm";

export const eventRoutes = new Elysia({
  prefix: "/devices",
  tags: ["Events"],
})
  .get(
    "/:id/events",
    ({ params: { id } }) =>
      db
        .select()
        .from(events)
        .where(eq(events.deviceId, id))
        .orderBy(desc(events.createdAt))
        .limit(100),
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "ดู events/telemetry ของอุปกรณ์" },
    }
  );
