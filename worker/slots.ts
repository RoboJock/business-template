import { randomId } from "./crypto";
import { getHours, getSettings } from "./store";
import {
  addDays,
  compareDateKeys,
  minutesFromMidnight,
  timeFromMinutes,
  weekdayForDateKey,
  zonedLocalToUtc,
  zonedParts,
} from "./time";

export type SlotView = {
  id: string;
  startsAt: string;
  endsAt: string;
  remaining: number;
  capacity: number;
  label: string;
};

export async function ensureSlotsForDate(db: D1Database, dateKey: string): Promise<SlotView[]> {
  const settings = await getSettings(db);
  const hours = await getHours(db);
  const weekday = weekdayForDateKey(dateKey, settings.timeZone);
  const dayHours = hours.find((row) => row.weekday === weekday);
  if (!dayHours || dayHours.closed || !dayHours.open_time || !dayHours.close_time) {
    return [];
  }

  const startMin = minutesFromMidnight(dayHours.open_time);
  const endMin = minutesFromMidnight(dayHours.close_time);
  const views: SlotView[] = [];

  for (let cursor = startMin; cursor + settings.slotMinutes <= endMin; cursor += settings.slotMinutes) {
    const start = zonedLocalToUtc(dateKey, timeFromMinutes(cursor), settings.timeZone);
    const end = new Date(start.getTime() + settings.slotMinutes * 60_000);
    const startsAt = start.toISOString();
    const endsAt = end.toISOString();
    let slot = await db
      .prepare("SELECT id, starts_at, ends_at, capacity, remaining FROM slots WHERE starts_at = ?")
      .bind(startsAt)
      .first<{ id: string; starts_at: string; ends_at: string; capacity: number; remaining: number }>();

    if (!slot) {
      const id = randomId();
      try {
        await db
          .prepare("INSERT INTO slots (id, starts_at, ends_at, capacity, remaining) VALUES (?, ?, ?, ?, ?)")
          .bind(id, startsAt, endsAt, settings.spotsPerSlot, settings.spotsPerSlot)
          .run();
        slot = { id, starts_at: startsAt, ends_at: endsAt, capacity: settings.spotsPerSlot, remaining: settings.spotsPerSlot };
      } catch {
        slot = await db
          .prepare("SELECT id, starts_at, ends_at, capacity, remaining FROM slots WHERE starts_at = ?")
          .bind(startsAt)
          .first<{ id: string; starts_at: string; ends_at: string; capacity: number; remaining: number }>();
      }
    }

    if (!slot) continue;
    if (new Date(slot.starts_at).getTime() <= Date.now()) continue;
    views.push({
      id: slot.id,
      startsAt: slot.starts_at,
      endsAt: slot.ends_at,
      remaining: slot.remaining,
      capacity: slot.capacity,
      label: new Intl.DateTimeFormat("en-US", {
        timeZone: settings.timeZone,
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(slot.starts_at)),
    });
  }

  return views;
}

export async function assertBookableDate(db: D1Database, dateKey: string): Promise<string | null> {
  const settings = await getSettings(db);
  const today = zonedParts(new Date(), settings.timeZone).dateKey;
  const last = addDays(today, settings.bookingHorizonDays);
  if (compareDateKeys(dateKey, today) < 0) return "That day has already passed.";
  if (compareDateKeys(dateKey, last) > 0) return "That day is past the booking window.";
  return null;
}
