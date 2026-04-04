import { pgTable, uuid, text, integer, timestamp, jsonb, boolean, primaryKey, doublePrecision } from "drizzle-orm/pg-core";

// ===== Sites =====
export const sites = pgTable("sites", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  location: text("location"),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// ===== Gateways =====
export const gateways = pgTable("gateways", {
  id: uuid("id").defaultRandom().primaryKey(),
  siteId: uuid("site_id").references(() => sites.id, { onDelete: "cascade" }),
  gatewayMac: text("gateway_mac").notNull().unique(),
  name: text("name").notNull(),
  lastSeen: timestamp("last_seen", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// ===== Devices =====
export const devices = pgTable("devices", {
  id: uuid("id").defaultRandom().primaryKey(),
  siteId: uuid("site_id").references(() => sites.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  devEui: text("dev_eui").notNull().unique(),
  addrHex: text("addr_hex").notNull(),
  fport: integer("fport").default(223).notNull(),
  deviceClass: text("device_class").default("C").notNull(),
  gatewayId: text("gateway_id"),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  lastSeen: timestamp("last_seen", { withTimezone: true }),
});

// ===== Commands =====
export const commands = pgTable("commands", {
  id: uuid("id").defaultRandom().primaryKey(),
  deviceId: uuid("device_id")
    .notNull()
    .references(() => devices.id),
  kind: text("kind").notNull(),
  value: integer("value"),
  status: text("status").default("queued").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  ackAt: timestamp("ack_at", { withTimezone: true }),
  error: text("error"),
});

// ===== Groups =====
export const groups = pgTable("groups", {
  id: uuid("id").defaultRandom().primaryKey(),
  siteId: uuid("site_id").references(() => sites.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const groupDevices = pgTable(
  "group_devices",
  {
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.groupId, table.deviceId] })]
);

// ===== Schedules =====
export const schedules = pgTable("schedules", {
  id: uuid("id").defaultRandom().primaryKey(),
  siteId: uuid("site_id").references(() => sites.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  action: text("action").notNull(),
  value: integer("value"),
  time: text("time").notNull(),
  days: text("days").notNull(),
  enabled: boolean("enabled").default(true).notNull(),
  deviceId: uuid("device_id").references(() => devices.id, { onDelete: "cascade" }),
  groupId: uuid("group_id").references(() => groups.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// ===== Events =====
export const events = pgTable("events", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  deviceId: uuid("device_id")
    .notNull()
    .references(() => devices.id),
  payload: jsonb("payload").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
