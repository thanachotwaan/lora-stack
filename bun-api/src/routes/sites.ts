import { Elysia, t } from "elysia";
import { db } from "../db";
import { sites, devices, gateways, groups, schedules } from "../db/schema";
import { eq, sql, count } from "drizzle-orm";

export const siteRoutes = new Elysia({ prefix: "/sites", tags: ["Sites"] })
  .get("/", async () => {
    const allSites = await db.select().from(sites);
    const result = [];
    for (const s of allSites) {
      const [devCount] = await db.select({ count: count() }).from(devices).where(eq(devices.siteId, s.id));
      const [gwCount] = await db.select({ count: count() }).from(gateways).where(eq(gateways.siteId, s.id));
      const [grpCount] = await db.select({ count: count() }).from(groups).where(eq(groups.siteId, s.id));
      result.push({
        ...s,
        deviceCount: devCount.count,
        gatewayCount: gwCount.count,
        groupCount: grpCount.count,
      });
    }
    return result;
  }, {
    detail: { summary: "ดู Sites ทั้งหมด" },
  })

  .get(
    "/:id",
    async ({ params: { id }, error }) => {
      const [site] = await db.select().from(sites).where(eq(sites.id, id));
      if (!site) return error(404, { message: "Site not found" });
      const siteDevices = await db.select().from(devices).where(eq(devices.siteId, id));
      const siteGateways = await db.select().from(gateways).where(eq(gateways.siteId, id));
      const siteGroups = await db.select().from(groups).where(eq(groups.siteId, id));
      const siteSchedules = await db.select().from(schedules).where(eq(schedules.siteId, id));
      return { ...site, devices: siteDevices, gateways: siteGateways, groups: siteGroups, schedules: siteSchedules };
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "ดู Site detail (พร้อม devices, gateways, groups, schedules)" },
    }
  )

  .post(
    "/",
    async ({ body }) => {
      const [site] = await db.insert(sites).values(body).returning();
      return site;
    },
    {
      body: t.Object({
        name: t.String(),
        location: t.Optional(t.String()),
        description: t.Optional(t.String()),
      }),
      detail: { summary: "สร้าง Site ใหม่" },
    }
  )

  .patch(
    "/:id",
    async ({ params: { id }, body, error }) => {
      const [site] = await db.update(sites).set(body).where(eq(sites.id, id)).returning();
      if (!site) return error(404, { message: "Site not found" });
      return site;
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      body: t.Object({
        name: t.Optional(t.String()),
        location: t.Optional(t.String()),
        description: t.Optional(t.String()),
      }),
      detail: { summary: "แก้ไข Site" },
    }
  )

  .delete(
    "/:id",
    async ({ params: { id }, error }) => {
      const [site] = await db.delete(sites).where(eq(sites.id, id)).returning();
      if (!site) return error(404, { message: "Site not found" });
      return { deleted: true };
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "ลบ Site (ลบ gateways, devices, groups ที่อยู่ใน site ด้วย)" },
    }
  )

  // === Gateways under site ===
  .get(
    "/:siteId/gateways",
    ({ params: { siteId } }) =>
      db.select().from(gateways).where(eq(gateways.siteId, siteId)),
    {
      params: t.Object({ siteId: t.String({ format: "uuid" }) }),
      detail: { summary: "ดู Gateways ของ Site" },
    }
  )

  .post(
    "/:siteId/gateways",
    async ({ params: { siteId }, body }) => {
      const [gw] = await db.insert(gateways).values({ ...body, siteId }).returning();
      return gw;
    },
    {
      params: t.Object({ siteId: t.String({ format: "uuid" }) }),
      body: t.Object({
        gatewayMac: t.String(),
        name: t.String(),
      }),
      detail: { summary: "เพิ่ม Gateway ใน Site" },
    }
  )

  // === Devices under site ===
  .get(
    "/:siteId/devices",
    ({ params: { siteId } }) =>
      db.select().from(devices).where(eq(devices.siteId, siteId)),
    {
      params: t.Object({ siteId: t.String({ format: "uuid" }) }),
      detail: { summary: "ดูอุปกรณ์ของ Site" },
    }
  )

  .get(
    "/:siteId/devices/map",
    async ({ params: { siteId } }) => {
      const devs = await db.select().from(devices).where(eq(devices.siteId, siteId));
      return devs.filter((d) => d.latitude && d.longitude);
    },
    {
      params: t.Object({ siteId: t.String({ format: "uuid" }) }),
      detail: { summary: "ดูอุปกรณ์พร้อมพิกัด GPS (สำหรับแผนที่)" },
    }
  )

  // === Groups under site ===
  .get(
    "/:siteId/groups",
    ({ params: { siteId } }) =>
      db.select().from(groups).where(eq(groups.siteId, siteId)),
    {
      params: t.Object({ siteId: t.String({ format: "uuid" }) }),
      detail: { summary: "ดูกลุ่มของ Site" },
    }
  )

  // === Schedules under site ===
  .get(
    "/:siteId/schedules",
    ({ params: { siteId } }) =>
      db.select().from(schedules).where(eq(schedules.siteId, siteId)),
    {
      params: t.Object({ siteId: t.String({ format: "uuid" }) }),
      detail: { summary: "ดู Schedules ของ Site" },
    }
  );
