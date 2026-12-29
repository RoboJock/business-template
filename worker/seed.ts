import { hashPassword, randomId } from "./crypto";
import type { SiteContent } from "./types";

export const DEFAULT_CONTENT: SiteContent = {
  businessName: "Northline Ceramics",
  tagline: "A neighborhood pottery studio on Mill Street.",
  description:
    "Wheel classes, open studio time, and a small shop of cups, bowls, and planters made in the back room.",
  about:
    "Northline is a one-room studio. We keep class sizes small, fire work on site, and leave the front shelves open so you can pick up a mug on the way home.",
  addressLine: "48 Mill Street",
  cityLine: "Asheville, NC 28801",
  phone: "(828) 555-0148",
  email: "hello@northline.example",
  bookButton: "Book a visit",
  hoursHeading: "Hours",
  servicesHeading: "What we offer",
  reviewsHeading: "From people who came in",
  contactHeading: "Visit the studio",
  heroPhoto: {
    src: "/photos/hero-wheel.jpg",
    alt: "Hands shaping clay on a pottery wheel",
  },
  gallery: [
    { src: "/photos/workshop.jpg", alt: "Potter throwing bowls in the workshop" },
    { src: "/photos/shelves.jpg", alt: "Handmade cups and bowls on studio shelves" },
    { src: "/photos/wheel-shelf.jpg", alt: "Ceramic pots on a shelf beside a potter's wheel" },
    { src: "/photos/clay-bowl.jpg", alt: "Hands shaping a small clay bowl" },
    { src: "/photos/kiln-work.jpg", alt: "Loading finished work into the kiln" },
    { src: "/photos/studio-kiln.jpg", alt: "Studio interior with clay walls and work tables" },
  ],
  reviewFlags: {},
  services: [
    {
      id: "wheel-class",
      name: "Wheel throwing class",
      description: "Two hours at the wheel with clay, tools, and firing included.",
      photo: { src: "/photos/hero-wheel.jpg", alt: "Hands shaping clay on a pottery wheel" },
    },
    {
      id: "open-studio",
      name: "Open studio visit",
      description: "Come in, see the shop, and try a short hand-building session.",
      photo: { src: "/photos/studio-kiln.jpg", alt: "Studio interior with clay walls and work tables" },
    },
    {
      id: "private-lesson",
      name: "Private lesson",
      description: "One-on-one time for beginners or returning students.",
      photo: { src: "/photos/clay-bowl.jpg", alt: "Hands shaping a small clay bowl" },
    },
    {
      id: "glaze-workshop",
      name: "Glaze workshop",
      description: "Glaze bisque pieces and learn how the kiln firing works.",
      photo: { src: "/photos/kiln-work.jpg", alt: "Loading finished work into the kiln" },
    },
  ],
};

async function insertUser(
  db: D1Database,
  email: string,
  name: string,
  password: string,
  role: "customer" | "staff" | "owner",
  canEdit: boolean,
) {
  const { hash, salt } = await hashPassword(password);
  const id = randomId();
  await db
    .prepare(
      "INSERT INTO users (id, email, name, password_hash, password_salt, role, can_edit, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(id, email, name, hash, salt, role, canEdit ? 1 : 0, new Date().toISOString())
    .run();
  return id;
}

export async function seedIfEmpty(db: D1Database): Promise<void> {
  const existing = await db.prepare("SELECT id FROM users LIMIT 1").first();
  if (existing) return;

  const now = new Date().toISOString();
  const ownerId = await insertUser(db, "owner@northline.example", "Avery Chen", "owner-demo", "owner", true);
  await insertUser(db, "staff@northline.example", "Sam Ortiz", "staff-demo", "staff", false);
  const mayaId = await insertUser(db, "maya@example.com", "Maya Brooks", "review-demo", "customer", false);
  const jonahId = await insertUser(db, "jonah@example.com", "Jonah Ellis", "review-demo", "customer", false);
  const priyaId = await insertUser(db, "priya@example.com", "Priya Shah", "review-demo", "customer", false);

  const settings: Array<[string, string]> = [
    ["slotMinutes", "60"],
    ["spotsPerSlot", "3"],
    ["bookingHorizonDays", "30"],
    ["timeZone", "America/New_York"],
  ];
  for (const [key, value] of settings) {
    await db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").bind(key, value).run();
  }

  const hours = [
    [0, 0, "11:00", "16:00"],
    [1, 1, null, null],
    [2, 0, "10:00", "18:00"],
    [3, 0, "10:00", "18:00"],
    [4, 0, "10:00", "18:00"],
    [5, 0, "10:00", "18:00"],
    [6, 0, "10:00", "18:00"],
  ] as const;
  for (const [weekday, closed, open, close] of hours) {
    await db
      .prepare("INSERT INTO hours (weekday, closed, open_time, close_time) VALUES (?, ?, ?, ?)")
      .bind(weekday, closed, open, close)
      .run();
  }

  const services = [
    ["wheel-class", 120, 1],
    ["open-studio", 60, 2],
    ["private-lesson", 60, 3],
    ["glaze-workshop", 90, 4],
  ] as const;
  for (const [id, duration, order] of services) {
    await db
      .prepare("INSERT INTO services (id, duration_minutes, sort_order) VALUES (?, ?, ?)")
      .bind(id, duration, order)
      .run();
  }

  const reviewFlags: SiteContent["reviewFlags"] = {};
  const reviews = [
    [mayaId, 5, "The wheel class was calm and clear. I left with a bowl I actually use.", 1],
    [jonahId, 5, "Small studio, good teachers, and the shop mugs are excellent.", 1],
    [priyaId, 4, "Booked an open studio visit on a Saturday. Easy to find and easy to book.", 1],
  ] as const;
  for (const [userId, rating, body, showOnHome] of reviews) {
    const id = randomId();
    reviewFlags[id] = { hidden: false, showOnHome: Boolean(showOnHome) };
    await db
      .prepare(
        "INSERT INTO reviews (id, user_id, rating, body, hidden, show_on_home, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?, ?)",
      )
      .bind(id, userId, rating, body, showOnHome, now, now)
      .run();
  }

  const content = JSON.stringify({ ...DEFAULT_CONTENT, reviewFlags });
  await db
    .prepare("INSERT INTO site_content (id, json, updated_at) VALUES ('published', ?, ?), ('draft', ?, ?)")
    .bind(content, now, content, now)
    .run();

  void ownerId;
}
