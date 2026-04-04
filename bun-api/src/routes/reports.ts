import { Elysia, t } from "elysia";
import { db } from "../db";
import { sites, devices, gateways, commands, groups } from "../db/schema";
import { eq, count, gte, lte, and, desc, sql } from "drizzle-orm";

export const reportRoutes = new Elysia({ prefix: "/reports", tags: ["Reports"] })
  // ภาพรวมทุก site
  .get(
    "/overview",
    async () => {
      const allSites = await db.select().from(sites);
      const [devTotal] = await db.select({ count: count() }).from(devices);
      const [gwTotal] = await db.select({ count: count() }).from(gateways);
      const [grpTotal] = await db.select({ count: count() }).from(groups);

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const [cmdToday] = await db
        .select({ count: count() })
        .from(commands)
        .where(gte(commands.createdAt, today));

      return {
        totalSites: allSites.length,
        totalDevices: devTotal.count,
        totalGateways: gwTotal.count,
        totalGroups: grpTotal.count,
        commandsToday: cmdToday.count,
      };
    },
    {
      detail: { summary: "ภาพรวมทั้งระบบ" },
    }
  )

  // สรุปของ site
  .get(
    "/sites/:siteId/summary",
    async ({ params: { siteId }, error }) => {
      const [site] = await db.select().from(sites).where(eq(sites.id, siteId));
      if (!site) return error(404, { message: "Site not found" });

      const [devCount] = await db.select({ count: count() }).from(devices).where(eq(devices.siteId, siteId));
      const [gwCount] = await db.select({ count: count() }).from(gateways).where(eq(gateways.siteId, siteId));
      const [grpCount] = await db.select({ count: count() }).from(groups).where(eq(groups.siteId, siteId));

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const siteDevices = await db.select({ id: devices.id }).from(devices).where(eq(devices.siteId, siteId));
      const deviceIds = siteDevices.map((d) => d.id);

      let commandsToday = 0;
      if (deviceIds.length > 0) {
        const [cmdCount] = await db
          .select({ count: count() })
          .from(commands)
          .where(
            and(
              sql`${commands.deviceId} = ANY(${deviceIds})`,
              gte(commands.createdAt, today)
            )
          );
        commandsToday = cmdCount.count;
      }

      return {
        site: site.name,
        deviceCount: devCount.count,
        gatewayCount: gwCount.count,
        groupCount: grpCount.count,
        commandsToday,
      };
    },
    {
      params: t.Object({ siteId: t.String({ format: "uuid" }) }),
      detail: { summary: "สรุปของ Site" },
    }
  )

  // ประวัติคำสั่งของ site
  .get(
    "/sites/:siteId/commands",
    async ({ params: { siteId }, query }) => {
      const siteDevices = await db.select({ id: devices.id }).from(devices).where(eq(devices.siteId, siteId));
      const deviceIds = siteDevices.map((d) => d.id);
      if (deviceIds.length === 0) return [];

      let q = db
        .select()
        .from(commands)
        .where(sql`${commands.deviceId} = ANY(${deviceIds})`)
        .orderBy(desc(commands.createdAt))
        .limit(100);

      return await q;
    },
    {
      params: t.Object({ siteId: t.String({ format: "uuid" }) }),
      detail: { summary: "ประวัติคำสั่งของ Site" },
    }
  );
