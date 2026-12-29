import { getCookie } from "./http";
import type { HoursRow, PublicUser, SettingsMap, SiteContent, UserRow } from "./types";
import { DEFAULT_CONTENT } from "./seed";

export async function getSettings(db: D1Database): Promise<SettingsMap> {
  const rows = await db.prepare("SELECT key, value FROM settings").all<{ key: string; value: string }>();
  const map = Object.fromEntries((rows.results ?? []).map((row) => [row.key, row.value]));
  return {
    slotMinutes: Number(map.slotMinutes ?? 60),
    spotsPerSlot: Number(map.spotsPerSlot ?? 3),
    bookingHorizonDays: Number(map.bookingHorizonDays ?? 30),
    timeZone: map.timeZone ?? "America/New_York",
  };
}

export async function getHours(db: D1Database): Promise<HoursRow[]> {
  const rows = await db.prepare("SELECT weekday, closed, open_time, close_time FROM hours ORDER BY weekday").all<HoursRow>();
  return rows.results ?? [];
}

export async function getContent(db: D1Database, which: "published" | "draft"): Promise<SiteContent> {
  const row = await db.prepare("SELECT json FROM site_content WHERE id = ?").bind(which).first<{ json: string }>();
  if (!row) return DEFAULT_CONTENT;
  return { ...DEFAULT_CONTENT, ...(JSON.parse(row.json) as SiteContent) };
}

export function toPublicUser(user: UserRow): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    canEdit: user.role === "owner" || user.can_edit === 1,
  };
}

export async function getSessionUser(db: D1Database, request: Request): Promise<UserRow | null> {
  const token = getCookie(request, "bt_session");
  if (!token) return null;
  const row = await db
    .prepare(
      `SELECT users.* FROM sessions
       JOIN users ON users.id = sessions.user_id
       WHERE sessions.id = ? AND sessions.expires_at > ?`,
    )
    .bind(token, new Date().toISOString())
    .first<UserRow>();
  return row ?? null;
}

export function canEditSite(user: UserRow | null): boolean {
  return Boolean(user && (user.role === "owner" || user.can_edit === 1));
}
