import { Elysia, t } from "elysia";
import { db } from "../db";
import { commands, devices } from "../db/schema";
import { eq, desc } from "drizzle-orm";
import { config } from "../config";

export async function enqueueAndSend(deviceId: string, kind: string, value?: number) {
  const [device] = await db
    .select()
    .from(devices)
    .where(eq(devices.id, deviceId));
  if (!device) throw new Error("Device not found");

  const [cmd] = await db
    .insert(commands)
    .values({ deviceId, kind, value: value ?? null, status: "queued" })
    .returning();

  const url = `${config.adapter.url}/${kind}`;
  const payload: Record<string, unknown> = {
    devEui: device.devEui,
    fPort: device.fport,
    addrHex: device.addrHex,
    gatewayId: device.gatewayId,
  };
  if (kind === "dim") payload.percent = value ?? 100;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": config.adapter.key,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    await db
      .update(commands)
      .set({ status: "failed", error: `Adapter ${res.status}: ${text}` })
      .where(eq(commands.id, cmd.id));
    throw new Error(`Adapter ${res.status}: ${text}`);
  }

  await db
    .update(commands)
    .set({ status: "sent", sentAt: new Date() })
    .where(eq(commands.id, cmd.id));

  return { id: cmd.id, status: "sent" };
}

export const commandRoutes = new Elysia({
  prefix: "/devices",
  tags: ["Commands"],
})
  .post(
    "/:id/on",
    async ({ params: { id }, error }) => {
      try {
        return await enqueueAndSend(id, "on");
      } catch (e: any) {
        if (e.message === "Device not found") return error(404, { message: e.message });
        return error(502, { message: "Adapter error", detail: e.message });
      }
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "เปิดไฟ" },
    }
  )

  .post(
    "/:id/on100",
    async ({ params: { id }, error }) => {
      try {
        return await enqueueAndSend(id, "dim", 100);
      } catch (e: any) {
        if (e.message === "Device not found") return error(404, { message: e.message });
        return error(502, { message: "Adapter error", detail: e.message });
      }
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "dim 100% (ON)" },
    }
  )

  .post(
    "/:id/off",
    async ({ params: { id }, error }) => {
      try {
        return await enqueueAndSend(id, "off");
      } catch (e: any) {
        if (e.message === "Device not found") return error(404, { message: e.message });
        return error(502, { message: "Adapter error", detail: e.message });
      }
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "ปิดไฟ" },
    }
  )

  .post(
    "/:id/dim",
    async ({ params: { id }, body, error }) => {
      try {
        return await enqueueAndSend(id, "dim", body.percent);
      } catch (e: any) {
        if (e.message === "Device not found") return error(404, { message: e.message });
        return error(502, { message: "Adapter error", detail: e.message });
      }
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      body: t.Object({ percent: t.Number({ minimum: 0, maximum: 100 }) }),
      detail: { summary: "หรี่ไฟ (0-100%)" },
    }
  )

  .post(
    "/:id/commands",
    async ({ params: { id }, body, error }) => {
      try {
        return await enqueueAndSend(id, body.kind, body.value);
      } catch (e: any) {
        if (e.message === "Device not found") return error(404, { message: e.message });
        return error(502, { message: "Adapter error", detail: e.message });
      }
    },
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      body: t.Object({
        kind: t.Union([t.Literal("on"), t.Literal("off"), t.Literal("dim")]),
        value: t.Optional(t.Number()),
      }),
      detail: { summary: "ส่งคำสั่ง (generic)" },
    }
  )

  .get(
    "/:id/commands",
    ({ params: { id } }) =>
      db
        .select()
        .from(commands)
        .where(eq(commands.deviceId, id))
        .orderBy(desc(commands.createdAt))
        .limit(100),
    {
      params: t.Object({ id: t.String({ format: "uuid" }) }),
      detail: { summary: "ดูประวัติคำสั่งของอุปกรณ์" },
    }
  )

  .post(
    "/batch",
    async ({ body, error }) => {
      if (body.deviceIds.length === 0)
        return error(400, { message: "deviceIds must not be empty" });

      const kind = body.action === "on100" ? "dim" : body.action;
      const value = body.action === "on100" ? 100 : body.value;

      const results = await Promise.allSettled(
        body.deviceIds.map((id) => enqueueAndSend(id, kind, value))
      );

      const sent = results.filter((r) => r.status === "fulfilled").length;
      const failed = results.filter((r) => r.status === "rejected").length;

      return { total: body.deviceIds.length, sent, failed };
    },
    {
      body: t.Object({
        deviceIds: t.Array(t.String({ format: "uuid" })),
        action: t.Union([
          t.Literal("on"),
          t.Literal("on100"),
          t.Literal("off"),
          t.Literal("dim"),
        ]),
        value: t.Optional(t.Number({ minimum: 0, maximum: 100 })),
      }),
      detail: { summary: "สั่งหลายหลอดพร้อมกัน (เลือก devices + action)" },
    }
  );
