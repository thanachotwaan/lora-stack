import { db } from "./db";
import { schedules } from "./db/schema";
import { enqueueAndSend } from "./routes/commands";

const DAY_MAP: Record<string, number> = {
  sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6,
};

function matchesNow(time: string, days: string): boolean {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const nowTime = `${hh}:${mm}`;

  if (nowTime !== time) return false;
  if (days === "everyday") return true;

  const todayNum = now.getDay();
  const dayList = days.split(",").map((d) => d.trim().toLowerCase());
  return dayList.some((d) => DAY_MAP[d] === todayNum);
}

const executedSet = new Set<string>();

async function runSchedules() {
  const now = new Date();
  const minuteKey = `${now.getHours()}:${now.getMinutes()}`;

  const allSchedules = await db.select().from(schedules);

  for (const s of allSchedules) {
    if (!s.enabled) continue;
    if (!matchesNow(s.time, s.days)) continue;

    const execKey = `${s.id}-${minuteKey}`;
    if (executedSet.has(execKey)) continue;
    executedSet.add(execKey);

    const kind = s.action === "on100" ? "dim" : s.action;
    const value = s.action === "on100" ? 100 : s.value ?? undefined;
    const deviceIds = s.deviceIds ? s.deviceIds.split(",") : [];

    try {
      await Promise.allSettled(
        deviceIds.map((id) => enqueueAndSend(id.trim(), kind, value))
      );
      console.log(`[SCHEDULE] ${s.name}: ${s.action} → ${deviceIds.length} devices`);
    } catch (e: any) {
      console.error(`[SCHEDULE ERROR] ${s.name}: ${e.message}`);
    }
  }

  if (executedSet.size > 1000) executedSet.clear();
}

export function startScheduler() {
  console.log("⏰ Scheduler started (checking every 1s)");
  let lastMinute = -1;
  setInterval(() => {
    const now = new Date();
    const currentMinute = now.getHours() * 60 + now.getMinutes();
    if (currentMinute !== lastMinute) {
      lastMinute = currentMinute;
      runSchedules();
    }
  }, 1000);
}
