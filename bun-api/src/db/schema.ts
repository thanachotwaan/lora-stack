import { pgTable, uuid, text, integer, timestamp, jsonb } from "drizzle-orm/pg-core";

export const devices = pgTable("devices", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  devEui: text("dev_eui").notNull().unique(),
  addrHex: text("addr_hex").notNull(),
  fport: integer("fport").default(223).notNull(),
  deviceClass: text("device_class").default("C").notNull(),
  gatewayId: text("gateway_id"),
  lastSeen: timestamp("last_seen", { withTimezone: true }),
});

export const commands = pgTable("commands", {
  id: uuid("id").defaultRandom().primaryKey(),
  deviceId: uuid("device_id")
    .notNull()
    .references(() => devices.id),
  kind: text("kind").notNull(), // 'on' | 'off' | 'dim'
  value: integer("value"),
  status: text("status").default("queued").notNull(), // 'queued' | 'sent' | 'acked' | 'failed'
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  ackAt: timestamp("ack_at", { withTimezone: true }),
  error: text("error"),
});

export const events = pgTable("events", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  deviceId: uuid("device_id")
    .notNull()
    .references(() => devices.id),
  payload: jsonb("payload").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
