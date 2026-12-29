import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { api } from "./api";
import { ThemeToggle } from "./ThemeToggle";
import type { HoursRow, Review, SiteContent, SitePayload, Slot, User } from "./types";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const PHOTO_CHOICES = [
  "/photos/hero-wheel.jpg",
  "/photos/workshop.jpg",
  "/photos/shelves.jpg",
  "/photos/wheel-shelf.jpg",
  "/photos/clay-bowl.jpg",
  "/photos/kiln-work.jpg",
  "/photos/studio-kiln.jpg",
];

function truthy(value: boolean | number) {
  return value === true || value === 1;
}

export default function App() {
  const [site, setSite] = useState<SitePayload | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [editing, setEditing] = useState(() => sessionStorage.getItem("bt-editing") === "1");
  const [draft, setDraft] = useState<SiteContent | null>(null);
  const [error, setError] = useState("");

  async function load(draftMode = editing) {
    const published = await api<SitePayload>("/api/site");
    const useDraft = Boolean(draftMode && published.user?.canEdit);
    const data = useDraft ? await api<SitePayload>("/api/site?draft=1") : published;
    setSite(data);
    setUser(data.user);
    if (useDraft) setDraft(data.content);
    else setDraft(null);
    document.title = data.content.businessName;
  }

  useEffect(() => {
    load(editing).catch((caught: Error) => setError(caught.message));
  }, []);

  const content = editing && draft ? draft : site?.content;

  async function saveDraft(next: SiteContent) {
    setDraft(next);
    await api("/api/editor/draft", { method: "PUT", body: JSON.stringify(next) });
  }

  if (!site || !content) {
    return <p className="wrap section">{error || "Loading the studio…"}</p>;
  }

  return (
    <>
      <header className="site-header">
        <Link className="brand" to="/">{content.businessName}</Link>
        <nav className="nav">
          <NavLink to="/" end>Home</NavLink>
          <NavLink to="/book">Book</NavLink>
          <NavLink to="/reviews">Reviews</NavLink>
          <NavLink to="/account">{user ? user.name : "Account"}</NavLink>
          {user?.role === "owner" ? <NavLink to="/owner">Owner</NavLink> : null}
          {user?.role === "staff" || user?.role === "owner" ? <NavLink to="/staff">Staff</NavLink> : null}
          {user?.canEdit ? (
            <button
              type="button"
              className="btn-secondary"
              onClick={async () => {
                const next = !editing;
                setEditing(next);
                sessionStorage.setItem("bt-editing", next ? "1" : "0");
                await load(next);
              }}
            >
              {editing ? "Leave editor" : "Edit site"}
            </button>
          ) : null}
          <ThemeToggle />
        </nav>
      </header>
      {editing ? (
        <div className="editor-bar">
          <span>Editor mode is on. Visitors still see the last published site.</span>
          <button className="btn" type="button" onClick={async () => { await api("/api/editor/publish", { method: "POST" }); await load(true); }}>Publish</button>
          <button className="btn-secondary" type="button" onClick={async () => { await api("/api/editor/discard", { method: "POST" }); await load(true); }}>Discard</button>
        </div>
      ) : null}
      <Routes>
        <Route path="/" element={<Home site={site} content={content} editing={editing} onChange={saveDraft} />} />
        <Route path="/book" element={<BookPage user={user} content={content} />} />
        <Route path="/reviews" element={<ReviewsPage user={user} editing={editing} />} />
        <Route path="/account" element={<AccountPage user={user} onAuth={async () => { await load(editing); }} />} />
        <Route path="/owner" element={user?.role === "owner" ? <OwnerPage /> : <Navigate to="/account" />} />
        <Route path="/staff" element={user?.role === "staff" || user?.role === "owner" ? <StaffPage /> : <Navigate to="/account" />} />
      </Routes>
      <footer className="footer wrap">
        {content.businessName} · {content.addressLine}, {content.cityLine}
      </footer>
    </>
  );
}

function Editable({
  value,
  editing,
  onChange,
  as = "span",
}: {
  value: string;
  editing: boolean;
  onChange: (value: string) => void;
  as?: "span" | "p" | "h1" | "h2";
}) {
  const Tag = as;
  if (!editing) return <Tag>{value}</Tag>;
  return (
    <Tag
      className="editable"
      contentEditable
      suppressContentEditableWarning
      onBlur={(event) => onChange(event.currentTarget.textContent ?? "")}
    >
      {value}
    </Tag>
  );
}

function Home({
  site,
  content,
  editing,
  onChange,
}: {
  site: SitePayload;
  content: SiteContent;
  editing: boolean;
  onChange: (content: SiteContent) => Promise<void>;
}) {
  const homeReviews = site.reviews.filter((review) => truthy(review.show_on_home) && review.rating >= 4);
  return (
    <>
      <section className="hero" style={{ backgroundImage: `url(${content.heroPhoto.src})` }}>
        <div className="hero-copy">
          <Editable as="h1" editing={editing} value={content.businessName} onChange={(businessName) => onChange({ ...content, businessName })} />
          <Editable as="p" editing={editing} value={content.tagline} onChange={(tagline) => onChange({ ...content, tagline })} />
          <Editable as="p" editing={editing} value={content.description} onChange={(description) => onChange({ ...content, description })} />
          <div className="hero-meta">
            <div>
              <strong>{content.hoursHeading}</strong>
              <HoursList hours={site.hours} />
            </div>
            <div>
              <strong>Find us</strong>
              <div><Editable editing={editing} value={content.addressLine} onChange={(addressLine) => onChange({ ...content, addressLine })} /></div>
              <div><Editable editing={editing} value={content.cityLine} onChange={(cityLine) => onChange({ ...content, cityLine })} /></div>
            </div>
          </div>
          {editing ? (
            <PhotoPicker
              label="Hero photo"
              photo={content.heroPhoto}
              onChange={(heroPhoto) => onChange({ ...content, heroPhoto })}
            />
          ) : (
            <Link className="btn" to="/book">{content.bookButton}</Link>
          )}
        </div>
      </section>
      <section className="section wrap">
        <div className="gallery">
          {content.gallery.map((photo, index) => (
            <div key={`${photo.src}-${index}`} className="photo-edit">
              <img src={photo.src} alt={photo.alt} />
              {editing ? (
                <PhotoPicker
                  label={`Gallery photo ${index + 1}`}
                  photo={photo}
                  onChange={(next) => {
                    const gallery = content.gallery.slice();
                    gallery[index] = next;
                    void onChange({ ...content, gallery });
                  }}
                />
              ) : null}
            </div>
          ))}
        </div>
      </section>
      <section className="section wrap two-col">
        <div>
          <Editable as="h2" editing={editing} value={content.servicesHeading} onChange={(servicesHeading) => onChange({ ...content, servicesHeading })} />
          <div className="service-list">
            {content.services.map((service, index) => (
              <article key={service.id}>
                <Editable as="h2" editing={editing} value={service.name} onChange={(name) => {
                  const services = content.services.slice();
                  services[index] = { ...service, name };
                  void onChange({ ...content, services });
                }} />
                <Editable as="p" editing={editing} value={service.description} onChange={(description) => {
                  const services = content.services.slice();
                  services[index] = { ...service, description };
                  void onChange({ ...content, services });
                }} />
              </article>
            ))}
          </div>
        </div>
        <div>
          <Editable as="h2" editing={editing} value={content.reviewsHeading} onChange={(reviewsHeading) => onChange({ ...content, reviewsHeading })} />
          <div className="review-list">
            {homeReviews.map((review) => (
              <article className="review" key={review.id}>
                <strong>{review.name}</strong>
                <div className="muted">{review.rating} / 5</div>
                <p>{review.body}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="section wrap">
        <Editable as="h2" editing={editing} value={content.contactHeading} onChange={(contactHeading) => onChange({ ...content, contactHeading })} />
        <Editable as="p" editing={editing} value={content.about} onChange={(about) => onChange({ ...content, about })} />
        <p><Editable editing={editing} value={content.phone} onChange={(phone) => onChange({ ...content, phone })} /></p>
        <p><Editable editing={editing} value={content.email} onChange={(email) => onChange({ ...content, email })} /></p>
      </section>
    </>
  );
}

function PhotoPicker({
  label,
  photo,
  onChange,
}: {
  label: string;
  photo: { src: string; alt: string };
  onChange: (photo: { src: string; alt: string }) => void;
}) {
  return (
    <div className="stack">
      <label>
        {label}
        <select value={PHOTO_CHOICES.includes(photo.src) ? photo.src : ""} onChange={(event) => onChange({ ...photo, src: event.target.value })}>
          <option value="">Keep current or paste a link</option>
          {PHOTO_CHOICES.map((src) => <option key={src} value={src}>{src}</option>)}
        </select>
      </label>
      <input value={photo.src} onChange={(event) => onChange({ ...photo, src: event.target.value })} placeholder="Image link" />
      <input value={photo.alt} onChange={(event) => onChange({ ...photo, alt: event.target.value })} placeholder="Photo description" />
    </div>
  );
}

function HoursList({ hours }: { hours: HoursRow[] }) {
  return (
    <table className="hours-table">
      <tbody>
        {hours.map((row) => (
          <tr key={row.weekday}>
            <td>{DAYS[row.weekday]}</td>
            <td>{row.closed ? "Closed" : `${row.open_time} – ${row.close_time}`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function BookPage({ user, content }: { user: User | null; content: SiteContent }) {
  const navigate = useNavigate();
  const [date, setDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  });
  const [serviceId, setServiceId] = useState(content.services[0]?.id ?? "");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotId, setSlotId] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    api<{ slots: Slot[]; reason?: string }>(`/api/slots?date=${date}`)
      .then((data) => {
        setSlots(data.slots);
        setMessage(data.reason ?? "");
      })
      .catch((caught: Error) => setMessage(caught.message));
  }, [date]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!user) {
      navigate("/account");
      return;
    }
    try {
      await api("/api/bookings", { method: "POST", body: JSON.stringify({ slotId, serviceId }) });
      setMessage("Your visit is confirmed.");
      const data = await api<{ slots: Slot[] }>(`/api/slots?date=${date}`);
      setSlots(data.slots);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Could not book.");
    }
  }

  return (
    <section className="section wrap">
      <h1>Book a visit</h1>
      {!user ? <p>Sign in or make an account before booking.</p> : null}
      <form className="form" onSubmit={submit}>
        <label>
          Service
          <select value={serviceId} onChange={(event) => setServiceId(event.target.value)}>
            {content.services.map((service) => <option key={service.id} value={service.id}>{service.name}</option>)}
          </select>
        </label>
        <label>
          Day
          <input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
        <div className="slot-grid">
          {slots.map((slot) => (
            <button
              key={slot.id}
              type="button"
              className={`slot${slot.remaining < 1 ? " full" : ""}${slotId === slot.id ? " picked" : ""}`}
              disabled={slot.remaining < 1}
              onClick={() => setSlotId(slot.id)}
            >
              {slot.label} · {slot.remaining < 1 ? "Full" : `${slot.remaining} left`}
            </button>
          ))}
        </div>
        <button className="btn" disabled={!slotId}>Confirm booking</button>
      </form>
      {message ? <p className="notice">{message}</p> : null}
    </section>
  );
}

function ReviewsPage({ user, editing }: { user: User | null; editing: boolean }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [mine, setMine] = useState<{ rating: number; body: string } | null>(null);
  const [rating, setRating] = useState(5);
  const [body, setBody] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    const data = await api<{ reviews: Review[]; mine: { rating: number; body: string } | null }>(`/api/reviews${editing ? "?draft=1" : ""}`);
    setReviews(data.reviews);
    setMine(data.mine);
    if (data.mine) {
      setRating(data.mine.rating);
      setBody(data.mine.body);
    }
  }

  useEffect(() => { load().catch((caught: Error) => setMessage(caught.message)); }, [editing]);

  return (
    <section className="section wrap">
      <h1>Reviews</h1>
      {user ? (
        <form className="form" onSubmit={async (event) => {
          event.preventDefault();
          try {
            await api("/api/reviews", { method: "POST", body: JSON.stringify({ rating, body }) });
            setMessage(mine ? "Your review was updated." : "Thanks for the review.");
            await load();
          } catch (caught) {
            setMessage(caught instanceof Error ? caught.message : "Could not save.");
          }
        }}>
          <label>Rating
            <select value={rating} onChange={(event) => setRating(Number(event.target.value))}>
              {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label>Your review
            <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={4} />
          </label>
          <button className="btn">{mine ? "Update review" : "Post review"}</button>
        </form>
      ) : <p>Make an account to leave a review. You can keep one review and edit it later.</p>}
      {message ? <p className="notice">{message}</p> : null}
      <div className="review-list" style={{ marginTop: 24 }}>
        {reviews.map((review) => (
          <article className="review" key={review.id}>
            <strong>{review.name}</strong>
            <div className="muted">{review.rating} / 5</div>
            <p>{review.body}</p>
            {editing ? (
              <div className="stack">
                <label><input type="checkbox" checked={!truthy(review.hidden)} onChange={async (event) => {
                  const next = reviews.map((item) => item.id === review.id ? { ...item, hidden: !event.target.checked } : item);
                  setReviews(next);
                  await api("/api/editor/reviews", { method: "PUT", body: JSON.stringify({ reviews: next.map((item) => ({ id: item.id, hidden: truthy(item.hidden), showOnHome: truthy(item.show_on_home) })) }) });
                }} /> Show on reviews page</label>
                <label><input type="checkbox" checked={truthy(review.show_on_home)} onChange={async (event) => {
                  const next = reviews.map((item) => item.id === review.id ? { ...item, show_on_home: event.target.checked } : item);
                  setReviews(next);
                  await api("/api/editor/reviews", { method: "PUT", body: JSON.stringify({ reviews: next.map((item) => ({ id: item.id, hidden: truthy(item.hidden), showOnHome: truthy(item.show_on_home) })) }) });
                }} /> Show on homepage</label>
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}

function AccountPage({ user, onAuth }: { user: User | null; onAuth: () => Promise<void> }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [bookings, setBookings] = useState<Array<{ id: string; status: string; starts_at: string; service_id: string }>>([]);

  useEffect(() => {
    if (!user) return;
    api<{ bookings: typeof bookings }>("/api/bookings/mine").then((data) => setBookings(data.bookings)).catch(() => undefined);
  }, [user]);

  if (!user) {
    return (
      <section className="section wrap">
        <h1>{mode === "signin" ? "Sign in" : "Make an account"}</h1>
        <form className="form" onSubmit={async (event) => {
          event.preventDefault();
          try {
            await api(mode === "signin" ? "/api/auth/signin" : "/api/auth/signup", {
              method: "POST",
              body: JSON.stringify({ name, email, password }),
            });
            await onAuth();
          } catch (caught) {
            setMessage(caught instanceof Error ? caught.message : "Could not continue.");
          }
        }}>
          {mode === "signup" ? <label>Name<input value={name} onChange={(event) => setName(event.target.value)} /></label> : null}
          <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
          <button className="btn">{mode === "signin" ? "Sign in" : "Create account"}</button>
        </form>
        <p><button className="btn-secondary" type="button" onClick={() => setMode(mode === "signin" ? "signup" : "signin")}>{mode === "signin" ? "Need an account?" : "Have an account?"}</button></p>
        {message ? <p className="error">{message}</p> : null}
        <p className="muted">Sample owner: owner@northline.example / owner-demo<br />Sample staff: staff@northline.example / staff-demo</p>
      </section>
    );
  }

  return (
    <section className="section wrap">
      <h1>Hello, {user.name}</h1>
      <p className="muted">{user.email}</p>
      <button className="btn-secondary" type="button" onClick={async () => { await api("/api/auth/signout", { method: "POST" }); await onAuth(); }}>Sign out</button>
      <h2>Your bookings</h2>
      <div className="stack">
        {bookings.map((booking) => (
          <article className="panel" key={booking.id}>
            <div>{new Date(booking.starts_at).toLocaleString()}</div>
            <div className="muted">{booking.service_id} · {booking.status}</div>
            {booking.status === "confirmed" ? (
              <button className="btn-secondary" type="button" onClick={async () => {
                await api(`/api/bookings/${booking.id}/cancel`, { method: "POST" });
                const data = await api<{ bookings: typeof bookings }>("/api/bookings/mine");
                setBookings(data.bookings);
              }}>Cancel booking</button>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}

function OwnerPage() {
  const [data, setData] = useState<any>(null);
  const [message, setMessage] = useState("");
  async function load() {
    setData(await api("/api/owner/overview"));
  }
  useEffect(() => { load().catch((caught: Error) => setMessage(caught.message)); }, []);
  const unread = useMemo(() => (data?.notices ?? []).filter((notice: { read: number }) => !notice.read).length, [data]);
  if (!data) return <p className="wrap section">{message || "Loading owner page…"}</p>;
  return (
    <section className="section wrap stack">
      <h1>Owner</h1>
      {unread ? <p className="notice">{unread} new booking{unread === 1 ? "" : "s"}.</p> : <p className="muted">No new booking notices.</p>}
      <button className="btn-secondary" type="button" onClick={async () => { await api("/api/owner/notices/read", { method: "POST" }); await load(); }}>Mark notices read</button>
      <form className="form" onSubmit={async (event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const hours = DAYS.map((_, weekday) => ({
          weekday,
          closed: form.get(`closed-${weekday}`) ? 1 : 0,
          open_time: String(form.get(`open-${weekday}`) || "10:00"),
          close_time: String(form.get(`close-${weekday}`) || "18:00"),
        }));
        await api("/api/owner/settings", {
          method: "PUT",
          body: JSON.stringify({
            slotMinutes: Number(form.get("slotMinutes")),
            spotsPerSlot: Number(form.get("spotsPerSlot")),
            bookingHorizonDays: Number(form.get("bookingHorizonDays")),
            hours,
          }),
        });
        setMessage("Settings saved.");
        await load();
      }}>
        <label>Slot length
          <select name="slotMinutes" defaultValue={data.settings.slotMinutes}>
            {[30, 60, 90, 120].map((value) => <option key={value} value={value}>{value} minutes</option>)}
          </select>
        </label>
        <label>Spots per slot<input name="spotsPerSlot" type="number" min={1} max={20} defaultValue={data.settings.spotsPerSlot} /></label>
        <label>Days ahead people can book<input name="bookingHorizonDays" type="number" min={1} max={365} defaultValue={data.settings.bookingHorizonDays} /></label>
        {data.hours.map((row: HoursRow) => (
          <div key={row.weekday} className="stack">
            <strong>{DAYS[row.weekday]}</strong>
            <label><input type="checkbox" name={`closed-${row.weekday}`} defaultChecked={Boolean(row.closed)} /> Closed</label>
            <input type="time" name={`open-${row.weekday}`} defaultValue={row.open_time ?? "10:00"} />
            <input type="time" name={`close-${row.weekday}`} defaultValue={row.close_time ?? "18:00"} />
          </div>
        ))}
        <button className="btn">Save hours and booking rules</button>
      </form>
      <h2>People</h2>
      {data.people.map((person: { id: string; name: string; email: string; role: string; can_edit: number }) => (
        <article className="panel" key={person.id}>
          <div>{person.name} · {person.email}</div>
          <div className="muted">{person.role}{person.can_edit ? " · editor" : ""}</div>
          {person.role !== "owner" ? (
            <div className="nav">
              <button className="btn-secondary" type="button" onClick={async () => {
                await api("/api/owner/people", { method: "PUT", body: JSON.stringify({ userId: person.id, role: person.role === "staff" ? "customer" : "staff", canEdit: Boolean(person.can_edit) }) });
                await load();
              }}>{person.role === "staff" ? "Make customer" : "Make staff"}</button>
              <button className="btn-secondary" type="button" onClick={async () => {
                await api("/api/owner/people", { method: "PUT", body: JSON.stringify({ userId: person.id, role: person.role, canEdit: !person.can_edit }) });
                await load();
              }}>{person.can_edit ? "Remove editor" : "Give editor permission"}</button>
            </div>
          ) : null}
        </article>
      ))}
      <h2>Bookings</h2>
      {data.bookings.map((booking: { id: string; name: string; starts_at: string; status: string; service_id: string }) => (
        <article className="panel" key={booking.id}>
          <div>{booking.name} · {new Date(booking.starts_at).toLocaleString()}</div>
          <div className="muted">{booking.service_id} · {booking.status}</div>
          {booking.status === "confirmed" ? <button className="btn-secondary" type="button" onClick={async () => { await api(`/api/bookings/${booking.id}/cancel`, { method: "POST" }); await load(); }}>Cancel</button> : null}
        </article>
      ))}
      {message ? <p className="notice">{message}</p> : null}
    </section>
  );
}

function StaffPage() {
  const [date, setDate] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  });
  const [bookings, setBookings] = useState<Array<{ id: string; name: string; starts_at: string; service_id: string }>>([]);
  useEffect(() => {
    api<{ bookings: typeof bookings }>(`/api/staff/day?date=${date}`).then((data) => setBookings(data.bookings)).catch(() => undefined);
  }, [date]);
  return (
    <section className="section wrap">
      <h1>Today’s appointments</h1>
      <label>Day <input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
      <div className="stack" style={{ marginTop: 16 }}>
        {bookings.length === 0 ? <p>No appointments for this day.</p> : bookings.map((booking) => (
          <article className="panel" key={booking.id}>
            <strong>{new Date(booking.starts_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</strong>
            <div>{booking.name}</div>
            <div className="muted">{booking.service_id}</div>
          </article>
        ))}
      </div>
    </section>
  );
}
