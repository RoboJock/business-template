import { hashPassword, randomId, randomToken, verifyPassword } from "./crypto";
import { clearSessionCookie, error, getCookie, json, readJson, sessionCookie } from "./http";
import { seedIfEmpty } from "./seed";
import { assertBookableDate, ensureSlotsForDate } from "./slots";
import { canEditSite, getContent, getHours, getSessionUser, getSettings, toPublicUser } from "./store";
import { addDays, zonedParts } from "./time";
import type { HoursRow, ReviewFlag, SiteContent, UserRow } from "./types";

const SESSION_DAYS = 14;
const MAX_PHOTO_BYTES = 1_800_000;

function detectImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return "image/gif";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

function photoBytes(value: ArrayBuffer | Uint8Array | number[]): Uint8Array {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return Uint8Array.from(value);
}

function isSecure(request: Request): boolean {
  return new URL(request.url).protocol === "https:";
}

async function requireUser(db: D1Database, request: Request): Promise<UserRow | Response> {
  const user = await getSessionUser(db, request);
  if (!user) return error("Sign in first.", 401);
  return user;
}

function requireOwner(user: UserRow): Response | null {
  if (user.role !== "owner") return error("Owner access only.", 403);
  return null;
}

function requireStaffOrOwner(user: UserRow): Response | null {
  if (user.role !== "owner" && user.role !== "staff") return error("Staff access only.", 403);
  return null;
}

async function handleApi(request: Request, env: Env): Promise<Response> {
  const db = env.DB;
  await seedIfEmpty(db);
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (path === "/api/site" && method === "GET") {
    const user = await getSessionUser(db, request);
    const wantsDraft = url.searchParams.get("draft") === "1";
    if (wantsDraft && !canEditSite(user)) return error("Editor access only.", 403);
    const content = await getContent(db, wantsDraft ? "draft" : "published");
    const hours = await getHours(db);
    const settings = await getSettings(db);
    const services = await db
      .prepare("SELECT id, duration_minutes, sort_order FROM services ORDER BY sort_order")
      .all<{ id: string; duration_minutes: number; sort_order: number }>();
    const reviews = await db
      .prepare(
        `SELECT reviews.id, reviews.rating, reviews.body, reviews.updated_at, users.name
         FROM reviews JOIN users ON users.id = reviews.user_id
         ORDER BY reviews.updated_at DESC`,
      )
      .all<{ id: string; rating: number; body: string; updated_at: string; name: string }>();
    const flags = content.reviewFlags ?? {};
    const visibleReviews = (reviews.results ?? [])
      .map((review) => {
        const flag = flags[review.id] ?? { hidden: false, showOnHome: review.rating >= 4 };
        return { ...review, hidden: flag.hidden, show_on_home: flag.showOnHome };
      })
      .filter((review) => wantsDraft || !review.hidden);
    return json({
      content,
      hours,
      settings,
      services: services.results ?? [],
      reviews: visibleReviews,
      user: user ? toPublicUser(user) : null,
    });
  }

  if (path === "/api/auth/signup" && method === "POST") {
    const body = await readJson<{ name?: string; email?: string; password?: string }>(request);
    const name = body?.name?.trim() ?? "";
    const email = body?.email?.trim().toLowerCase() ?? "";
    const password = body?.password ?? "";
    if (name.length < 2) return error("Enter your name.");
    if (!email.includes("@")) return error("Enter a valid email.");
    if (password.length < 8) return error("Use a password with at least 8 characters.");
    const taken = await db.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
    if (taken) return error("That email already has an account.");
    const { hash, salt } = await hashPassword(password);
    const id = randomId();
    await db
      .prepare(
        "INSERT INTO users (id, email, name, password_hash, password_salt, role, can_edit, created_at) VALUES (?, ?, ?, ?, ?, 'customer', 0, ?)",
      )
      .bind(id, email, name, hash, salt, new Date().toISOString())
      .run();
    return createSession(db, request, id);
  }

  if (path === "/api/auth/signin" && method === "POST") {
    const body = await readJson<{ email?: string; password?: string }>(request);
    const email = body?.email?.trim().toLowerCase() ?? "";
    const password = body?.password ?? "";
    const user = await db.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<UserRow>();
    if (!user || !(await verifyPassword(password, user.password_salt, user.password_hash))) {
      return error("Email or password is wrong.", 401);
    }
    return createSession(db, request, user.id);
  }

  if (path === "/api/auth/signout" && method === "POST") {
    const token = getCookie(request, "bt_session");
    if (token) await db.prepare("DELETE FROM sessions WHERE id = ?").bind(token).run();
    return json({ ok: true }, 200, { "Set-Cookie": clearSessionCookie(isSecure(request)) });
  }

  if (path === "/api/me" && method === "GET") {
    const user = await getSessionUser(db, request);
    return json({ user: user ? toPublicUser(user) : null });
  }

  if (path === "/api/slots" && method === "GET") {
    const dateKey = url.searchParams.get("date") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return error("Pick a date.");
    const blocked = await assertBookableDate(db, dateKey);
    if (blocked) return json({ slots: [], reason: blocked });
    const slots = await ensureSlotsForDate(db, dateKey);
    return json({ slots });
  }

  if (path === "/api/bookings" && method === "POST") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    const body = await readJson<{ slotId?: string; serviceId?: string }>(request);
    if (!body?.slotId || !body.serviceId) return error("Pick a service and a time.");
    const service = await db.prepare("SELECT id FROM services WHERE id = ?").bind(body.serviceId).first();
    if (!service) return error("That service is not available.");
    const slot = await db
      .prepare("SELECT id, starts_at FROM slots WHERE id = ?")
      .bind(body.slotId)
      .first<{ id: string; starts_at: string }>();
    if (!slot) return error("That time is not available.");
    if (new Date(slot.starts_at).getTime() <= Date.now()) return error("That time has already started.");
    const settings = await getSettings(db);
    const dateKey = zonedParts(new Date(slot.starts_at), settings.timeZone).dateKey;
    const blocked = await assertBookableDate(db, dateKey);
    if (blocked) return error(blocked);

    const claimed = await db
      .prepare("UPDATE slots SET remaining = remaining - 1 WHERE id = ? AND remaining > 0 RETURNING id, remaining")
      .bind(slot.id)
      .first<{ id: string; remaining: number }>();
    if (!claimed) return error("That time is full.", 409);

    const bookingId = randomId();
    const now = new Date().toISOString();
    try {
      await db.batch([
        db
          .prepare(
            "INSERT INTO bookings (id, user_id, slot_id, service_id, status, created_at) VALUES (?, ?, ?, ?, 'confirmed', ?)",
          )
          .bind(bookingId, user.id, slot.id, body.serviceId, now),
        db
          .prepare("INSERT INTO owner_notices (id, booking_id, read, created_at) VALUES (?, ?, 0, ?)")
          .bind(randomId(), bookingId, now),
      ]);
    } catch {
      await db.prepare("UPDATE slots SET remaining = remaining + 1 WHERE id = ? AND remaining < capacity").bind(slot.id).run();
      return error("Could not save that booking.", 500);
    }
    return json({ id: bookingId, status: "confirmed" });
  }

  if (path === "/api/bookings/mine" && method === "GET") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    const rows = await db
      .prepare(
        `SELECT bookings.id, bookings.status, bookings.created_at, bookings.service_id, slots.starts_at, slots.ends_at
         FROM bookings JOIN slots ON slots.id = bookings.slot_id
         WHERE bookings.user_id = ?
         ORDER BY slots.starts_at DESC`,
      )
      .bind(user.id)
      .all();
    return json({ bookings: rows.results ?? [] });
  }

  const cancelMatch = path.match(/^\/api\/bookings\/([^/]+)\/cancel$/);
  if (cancelMatch && method === "POST") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    const booking = await db
      .prepare("SELECT id, user_id, slot_id, status FROM bookings WHERE id = ?")
      .bind(cancelMatch[1])
      .first<{ id: string; user_id: string; slot_id: string; status: string }>();
    if (!booking) return error("Booking not found.", 404);
    if (booking.user_id !== user.id && user.role !== "owner") return error("You cannot cancel that booking.", 403);
    if (booking.status !== "confirmed") return error("That booking is already cancelled.");
    const updated = await db
      .prepare("UPDATE bookings SET status = 'cancelled' WHERE id = ? AND status = 'confirmed' RETURNING id")
      .bind(booking.id)
      .first();
    if (!updated) return error("That booking is already cancelled.");
    await db
      .prepare("UPDATE slots SET remaining = remaining + 1 WHERE id = ? AND remaining < capacity")
      .bind(booking.slot_id)
      .run();
    return json({ ok: true });
  }

  if (path === "/api/reviews" && method === "GET") {
    const user = await getSessionUser(db, request);
    const editor = canEditSite(user) && url.searchParams.get("draft") === "1";
    const content = await getContent(db, editor ? "draft" : "published");
    const flags = content.reviewFlags ?? {};
    const rows = await db
      .prepare(
        `SELECT reviews.id, reviews.rating, reviews.body, reviews.updated_at, users.name, reviews.user_id
         FROM reviews JOIN users ON users.id = reviews.user_id
         ORDER BY reviews.updated_at DESC`,
      )
      .all<{ id: string; rating: number; body: string; updated_at: string; name: string; user_id: string }>();
    const reviews = (rows.results ?? [])
      .map((review) => {
        const flag = flags[review.id] ?? { hidden: false, showOnHome: review.rating >= 4 };
        return { ...review, hidden: flag.hidden, show_on_home: flag.showOnHome };
      })
      .filter((review) => editor || !review.hidden);
    const mine = user
      ? await db.prepare("SELECT id, rating, body FROM reviews WHERE user_id = ?").bind(user.id).first()
      : null;
    return json({ reviews, mine });
  }

  if (path === "/api/reviews" && method === "POST") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    const body = await readJson<{ rating?: number; body?: string }>(request);
    const rating = Number(body?.rating);
    const text = body?.body?.trim() ?? "";
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) return error("Pick a rating from 1 to 5.");
    if (text.length < 8) return error("Write a little more about your visit.");
    const now = new Date().toISOString();
    const existing = await db.prepare("SELECT id FROM reviews WHERE user_id = ?").bind(user.id).first<{ id: string }>();
    if (existing) {
      await db
        .prepare("UPDATE reviews SET rating = ?, body = ?, updated_at = ? WHERE id = ?")
        .bind(rating, text, now, existing.id)
        .run();
      return json({ id: existing.id, updated: true });
    }
    const id = randomId();
    await db
      .prepare(
        "INSERT INTO reviews (id, user_id, rating, body, hidden, show_on_home, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?)",
      )
      .bind(id, user.id, rating, text, rating >= 4 ? 1 : 0, now, now)
      .run();
    await addReviewFlag(db, id, { hidden: false, showOnHome: rating >= 4 });
    return json({ id, updated: false });
  }

  if (path === "/api/editor/photos" && method === "POST") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    if (!canEditSite(user)) return error("Editor access only.", 403);
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return error("Choose an image file.");
    if (file.size > MAX_PHOTO_BYTES) return error("That image is too large. Use a file under 1.8 MB.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = detectImageMime(bytes);
    if (!mime) return error("Choose an image file.");
    const id = randomId();
    await db
      .prepare("INSERT INTO uploaded_photos (id, mime, bytes, created_at) VALUES (?, ?, ?, ?)")
      .bind(id, mime, bytes, new Date().toISOString())
      .run();
    return json({ src: `/api/photos/${id}` });
  }

  const uploadedPhoto = path.match(/^\/api\/photos\/([0-9a-f-]{36})$/i);
  if (uploadedPhoto && method === "GET") {
    const row = await db
      .prepare("SELECT mime, bytes FROM uploaded_photos WHERE id = ?")
      .bind(uploadedPhoto[1])
      .first<{ mime: string; bytes: ArrayBuffer | Uint8Array | number[] }>();
    if (!row) return error("Photo not found.", 404);
    return new Response(photoBytes(row.bytes), {
      headers: {
        "Content-Type": row.mime,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  }

  if (path === "/api/editor/draft" && method === "PUT") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    if (!canEditSite(user)) return error("Editor access only.", 403);
    const body = await readJson<SiteContent>(request);
    if (!body?.businessName) return error("Draft content is missing.");
    await db
      .prepare("UPDATE site_content SET json = ?, updated_at = ? WHERE id = 'draft'")
      .bind(JSON.stringify(body), new Date().toISOString())
      .run();
    return json({ ok: true });
  }

  if (path === "/api/editor/publish" && method === "POST") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    if (!canEditSite(user)) return error("Editor access only.", 403);
    const draft = await getContent(db, "draft");
    const now = new Date().toISOString();
    await db
      .prepare("UPDATE site_content SET json = ?, updated_at = ? WHERE id = 'published'")
      .bind(JSON.stringify(draft), now)
      .run();
    return json({ ok: true });
  }

  if (path === "/api/editor/discard" && method === "POST") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    if (!canEditSite(user)) return error("Editor access only.", 403);
    const published = await getContent(db, "published");
    await db
      .prepare("UPDATE site_content SET json = ?, updated_at = ? WHERE id = 'draft'")
      .bind(JSON.stringify(published), new Date().toISOString())
      .run();
    return json({ ok: true });
  }

  if (path === "/api/editor/reviews" && method === "PUT") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    if (!canEditSite(user)) return error("Editor access only.", 403);
    const body = await readJson<{ reviews?: Array<{ id: string; hidden: boolean; showOnHome: boolean }> }>(request);
    if (!body?.reviews) return error("Review picks are missing.");
    const draft = await getContent(db, "draft");
    const reviewFlags = { ...(draft.reviewFlags ?? {}) };
    for (const review of body.reviews) {
      reviewFlags[review.id] = { hidden: review.hidden, showOnHome: review.showOnHome };
    }
    await db
      .prepare("UPDATE site_content SET json = ?, updated_at = ? WHERE id = 'draft'")
      .bind(JSON.stringify({ ...draft, reviewFlags }), new Date().toISOString())
      .run();
    return json({ ok: true });
  }

  if (path === "/api/owner/overview" && method === "GET") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    const denied = requireOwner(user);
    if (denied) return denied;
    const settings = await getSettings(db);
    const hours = await getHours(db);
    const notices = await db
      .prepare(
        `SELECT owner_notices.id, owner_notices.read, owner_notices.created_at, bookings.id AS booking_id,
                users.name, users.email, slots.starts_at, bookings.service_id
         FROM owner_notices
         JOIN bookings ON bookings.id = owner_notices.booking_id
         JOIN users ON users.id = bookings.user_id
         JOIN slots ON slots.id = bookings.slot_id
         ORDER BY owner_notices.created_at DESC
         LIMIT 30`,
      )
      .all();
    const bookings = await db
      .prepare(
        `SELECT bookings.id, bookings.status, bookings.service_id, bookings.created_at,
                users.name, users.email, slots.starts_at
         FROM bookings
         JOIN users ON users.id = bookings.user_id
         JOIN slots ON slots.id = bookings.slot_id
         ORDER BY slots.starts_at DESC
         LIMIT 100`,
      )
      .all();
    const people = await db
      .prepare("SELECT id, email, name, role, can_edit FROM users ORDER BY role, name")
      .all();
    const viewed = await db.prepare("SELECT value FROM settings WHERE key = 'ownerPageViewedAt'").first<{ value: string }>();
    const newBookings = viewed?.value
      ? await db.prepare("SELECT COUNT(*) AS count FROM owner_notices WHERE created_at > ?").bind(viewed.value).first<{ count: number }>()
      : await db.prepare("SELECT COUNT(*) AS count FROM owner_notices WHERE read = 0").first<{ count: number }>();
    return json({
      settings,
      hours,
      notices: notices.results ?? [],
      newBookingsSinceView: Number(newBookings?.count ?? 0),
      bookings: bookings.results ?? [],
      people: people.results ?? [],
    });
  }

  if (path === "/api/owner/settings" && method === "PUT") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    const denied = requireOwner(user);
    if (denied) return denied;
    const body = await readJson<{
      slotMinutes?: number;
      spotsPerSlot?: number;
      bookingHorizonDays?: number;
      hours?: HoursRow[];
    }>(request);
    const slotMinutes = Number(body?.slotMinutes);
    const spotsPerSlot = Number(body?.spotsPerSlot);
    const horizon = Number(body?.bookingHorizonDays);
    if (![30, 60, 90, 120].includes(slotMinutes)) return error("Slot length must be 30, 60, 90, or 120 minutes.");
    if (!Number.isInteger(spotsPerSlot) || spotsPerSlot < 1 || spotsPerSlot > 20) return error("Spots per slot must be 1 to 20.");
    if (!Number.isInteger(horizon) || horizon < 1 || horizon > 365) return error("Booking window must be 1 to 365 days.");
    await db.batch([
      db.prepare("UPDATE settings SET value = ? WHERE key = 'slotMinutes'").bind(String(slotMinutes)),
      db.prepare("UPDATE settings SET value = ? WHERE key = 'spotsPerSlot'").bind(String(spotsPerSlot)),
      db.prepare("UPDATE settings SET value = ? WHERE key = 'bookingHorizonDays'").bind(String(horizon)),
    ]);
    if (body?.hours) {
      for (const row of body.hours) {
        await db
          .prepare("UPDATE hours SET closed = ?, open_time = ?, close_time = ? WHERE weekday = ?")
          .bind(row.closed ? 1 : 0, row.closed ? null : row.open_time, row.closed ? null : row.close_time, row.weekday)
          .run();
      }
    }
    return json({ ok: true });
  }

  if (path === "/api/owner/notices/read" && method === "POST") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    const denied = requireOwner(user);
    if (denied) return denied;
    await db.prepare("UPDATE owner_notices SET read = 1 WHERE read = 0").run();
    return json({ ok: true });
  }

  if (path === "/api/owner/notices/viewed" && method === "POST") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    const denied = requireOwner(user);
    if (denied) return denied;
    const viewedAt = new Date().toISOString();
    await db
      .prepare("INSERT INTO settings (key, value) VALUES ('ownerPageViewedAt', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
      .bind(viewedAt)
      .run();
    await db.prepare("UPDATE owner_notices SET read = 1 WHERE read = 0").run();
    return json({ ok: true, viewedAt });
  }

  if (path === "/api/owner/people" && method === "PUT") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    const denied = requireOwner(user);
    if (denied) return denied;
    const body = await readJson<{ userId?: string; role?: string; canEdit?: boolean }>(request);
    if (!body?.userId) return error("Pick an account.");
    const target = await db.prepare("SELECT id, role FROM users WHERE id = ?").bind(body.userId).first<{ id: string; role: string }>();
    if (!target) return error("Account not found.", 404);
    if (target.role === "owner") return error("The owner account cannot be changed here.");
    const role = body.role === "staff" ? "staff" : "customer";
    await db
      .prepare("UPDATE users SET role = ?, can_edit = ? WHERE id = ?")
      .bind(role, body.canEdit ? 1 : 0, body.userId)
      .run();
    return json({ ok: true });
  }

  if (path === "/api/staff/day" && method === "GET") {
    const user = await requireUser(db, request);
    if (user instanceof Response) return user;
    const denied = requireStaffOrOwner(user);
    if (denied) return denied;
    const settings = await getSettings(db);
    const dateKey = url.searchParams.get("date") ?? zonedParts(new Date(), settings.timeZone).dateKey;
    const start = `${dateKey}T00:00:00`;
    const next = addDays(dateKey, 1);
    const rows = await db
      .prepare(
        `SELECT bookings.id, bookings.status, bookings.service_id, users.name, users.email, slots.starts_at, slots.ends_at
         FROM bookings
         JOIN users ON users.id = bookings.user_id
         JOIN slots ON slots.id = bookings.slot_id
         WHERE bookings.status = 'confirmed'
         ORDER BY slots.starts_at`,
      )
      .all<{ starts_at: string }>();
    const bookings = (rows.results ?? []).filter((row) => {
      const key = zonedParts(new Date(row.starts_at), settings.timeZone).dateKey;
      return key === dateKey;
    });
    void start;
    void next;
    return json({ date: dateKey, bookings });
  }

  return error("Not found.", 404);
}

async function addReviewFlag(db: D1Database, reviewId: string, flag: ReviewFlag): Promise<void> {
  for (const which of ["published", "draft"] as const) {
    const content = await getContent(db, which);
    const reviewFlags = { ...(content.reviewFlags ?? {}), [reviewId]: flag };
    await db
      .prepare("UPDATE site_content SET json = ?, updated_at = ? WHERE id = ?")
      .bind(JSON.stringify({ ...content, reviewFlags }), new Date().toISOString(), which)
      .run();
  }
}

async function createSession(db: D1Database, request: Request, userId: string): Promise<Response> {
  const token = randomToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await db.prepare("INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)").bind(token, userId, expires).run();
  const user = await db.prepare("SELECT * FROM users WHERE id = ?").bind(userId).first<UserRow>();
  return json(
    { user: user ? toPublicUser(user) : null },
    200,
    { "Set-Cookie": sessionCookie(token, SESSION_DAYS * 24 * 60 * 60, isSecure(request)) },
  );
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try {
        return await handleApi(request, env);
      } catch (caught) {
        console.error(JSON.stringify({ message: "api_error", error: String(caught) }));
        return error("Something went wrong.", 500);
      }
    }
    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
