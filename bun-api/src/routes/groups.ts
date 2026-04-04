import { Elysia, t } from "elysia";
import { db } from "../db";
import { groups, groupDevices, devices } from "../db/schema";
import { eq, inArray } from "drizzle-orm";
import { enqueueAndSend } from "./commands";

export const groupRoutes = new Elysia({ prefix: "/groups", tags: ["Groups"] })
  .get("/", async () => {
    const allGroups = await db.select().from(groups);
    const result = [];
    for (const g of allGroups) {
      const members = await db
        .select({ deviceId: groupDevices.deviceId })
        .from(groupDevices)
        .where(eq(groupDevices.groupId, g.id));
      result.push({ ...g, deviceCount: members.length });
    }
    return result;
  }, {
    detail: { summary: "ดูกลุ่มทั้งหมด" },
  })

  .get(
    "/:id",
    async ({ params: { id }, error }) => {
      const [group] = await db.select().from(groups).where(eq(groups.id, id));
      if (!group) return error(404, { message: "Group not found" });
      const members = await db
        .select()
        .from(groupDevices)
        .innerJoin(devices, eq(groupDevices.deviceId, devices.id))
        .where(eq(groupDevices.groupId, id));
      return { ...group, devices: members.map((m) => m.devices) };
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "ดูกลุ่ม + อุปกรณ์ในกลุ่ม" },
    }
  )

  .post(
    "/",
    async ({ body }) => {
      const [group] = await db.insert(groups).values(body).returning();
      return group;
    },
    {
      body: t.Object({
        name: t.String(),
        description: t.Optional(t.String()),
        siteId: t.Optional(t.String({ format: "uuid" })),
      }),
      detail: { summary: "สร้างกลุ่มใหม่" },
    }
  )

  .patch(
    "/:id",
    async ({ params: { id }, body, error }) => {
      const [group] = await db
        .update(groups)
        .set(body)
        .where(eq(groups.id, id))
        .returning();
      if (!group) return error(404, { message: "Group not found" });
      return group;
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      body: t.Object({
        name: t.Optional(t.String()),
        description: t.Optional(t.String()),
      }),
      detail: { summary: "แก้ไขกลุ่ม" },
    }
  )

  .delete(
    "/:id",
    async ({ params: { id }, error }) => {
      const [group] = await db.delete(groups).where(eq(groups.id, id)).returning();
      if (!group) return error(404, { message: "Group not found" });
      return { deleted: true };
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "ลบกลุ่ม" },
    }
  )

  // === จัดการ devices ในกลุ่ม ===

  .post(
    "/:id/devices",
    async ({ params: { id }, body, error }) => {
      const [group] = await db.select().from(groups).where(eq(groups.id, id));
      if (!group) return error(404, { message: "Group not found" });
      const values = body.deviceIds.map((deviceId) => ({ groupId: id, deviceId }));
      await db.insert(groupDevices).values(values).onConflictDoNothing();
      return { added: body.deviceIds.length };
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      body: t.Object({ deviceIds: t.Array(t.String({ format: "uuid" })) }),
      detail: { summary: "เพิ่มอุปกรณ์เข้ากลุ่ม" },
    }
  )

  .delete(
    "/:id/devices/:deviceId",
    async ({ params: { id, deviceId } }) => {
      await db
        .delete(groupDevices)
        .where(eq(groupDevices.groupId, id));
      return { removed: true };
    },
    {
      params: t.Object({
        id: t.String({ format: "uuid" }),
        deviceId: t.String({ format: "uuid" }),
      }),
      detail: { summary: "ลบอุปกรณ์ออกจากกลุ่ม" },
    }
  )

  // === สั่งทั้งกลุ่ม ===

  .post(
    "/:id/on",
    async ({ params: { id }, error }) => {
      return await sendGroupCommand(id, "on", error);
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "เปิดทั้งกลุ่ม" },
    }
  )

  .post(
    "/:id/on100",
    async ({ params: { id }, error }) => {
      return await sendGroupCommand(id, "dim", error, 100);
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "dim 100% (ON) ทั้งกลุ่ม" },
    }
  )

  .post(
    "/:id/off",
    async ({ params: { id }, error }) => {
      return await sendGroupCommand(id, "off", error);
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "ปิดทั้งกลุ่ม" },
    }
  )

  .post(
    "/:id/dim",
    async ({ params: { id }, body, error }) => {
      return await sendGroupCommand(id, "dim", error, body.percent);
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      body: t.Object({ percent: t.Number({ minimum: 0, maximum: 100 }) }),
      detail: { summary: "หรี่ทั้งกลุ่ม" },
    }
  );

async function sendGroupCommand(
  groupId: string,
  kind: string,
  error: any,
  value?: number
) {
  const members = await db
    .select({ deviceId: groupDevices.deviceId })
    .from(groupDevices)
    .where(eq(groupDevices.groupId, groupId));

  if (members.length === 0) return error(404, { message: "Group empty or not found" });

  const results = await Promise.allSettled(
    members.map((m) => enqueueAndSend(m.deviceId, kind, value))
  );

  const sent = results.filter((r) => r.status === "fulfilled").length;
  const failed = results.filter((r) => r.status === "rejected").length;

  return { total: members.length, sent, failed };
}
