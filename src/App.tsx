import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { api } from "./api";
import { Slideshow, StarPicker, Stars } from "./Slideshow";
import { ThemeToggle } from "./ThemeToggle";
import type { HoursRow, Review, SiteContent, SitePayload, SitePhoto, Slot, User } from "./types";

const SERVICE_PHOTOS: Record<string, SitePhoto> = {
  "wheel-class": { src: "/photos/hero-wheel.jpg", alt: "Hands shaping clay on a pottery wheel" },
  "open-studio": { src: "/photos/studio-kiln.jpg", alt: "Studio interior with clay walls and work tables" },
  "private-lesson": { src: "/photos/clay-bowl.jpg", alt: "Hands shaping a small clay bowl" },
  "glaze-workshop": { src: "/photos/kiln-work.jpg", alt: "Loading finished work into the kiln" },
};

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif";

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
          <NavLink className={user ? "nav-user" : undefined} to="/account">{user ? user.name : "Account"}</NavLink>
          {user?.role === "owner" ? <NavLink to="/owner">Owner</NavLink> : null}
          {user?.role === "staff" || user?.role === "owner" ? <NavLink to="/staff">Staff</NavLink> : null}
          {user?.canEdit ? (
            <button
              type="button"
              className="editor-toggle"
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
        <Route path="/book" element={<BookPage user={user} content={content} site={site} />} />
        <Route path="/reviews" element={<ReviewsPage user={user} editing={editing} />} />
        <Route path="/account" element={<AccountPage user={user} onAuth={async () => { await load(editing); }} />} />
        <Route path="/owner" element={user?.role === "owner" ? <OwnerPage /> : <Navigate to="/account" />} />
        <Route path="/staff" element={user?.role === "staff" || user?.role === "owner" ? <StaffPage /> : <Navigate to="/account" />} />
      </Routes>
      <footer className="footer">
        <div className="wrap footer-inner">
          <div>{content.businessName} · {content.addressLine}, {content.cityLine}</div>
          <div className="footer-contact">
            {editing ? (
              <>
                <div className="footer-item"><PhoneIcon /><Editable editing value={content.phone} onChange={(phone) => saveDraft({ ...content, phone })} /></div>
                <div className="footer-item"><MailIcon /><Editable editing value={content.email} onChange={(email) => saveDraft({ ...content, email })} /></div>
              </>
            ) : (
              <>
                <a className="footer-item" href={`tel:${content.phone.replace(/[^\d+]/g, "")}`}><PhoneIcon /><span>{content.phone}</span></a>
                <a className="footer-item" href={`mailto:${content.email}`}><MailIcon /><span>{content.email}</span></a>
              </>
            )}
          </div>
        </div>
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
  const [reviewPageSize, setReviewPageSize] = useState(2);

  useEffect(() => {
    function update() {
      const width = window.innerWidth;
      setReviewPageSize(width >= 1280 ? 3 : width >= 760 ? 2 : 1);
    }
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  return (
    <>
      <section className="hero" style={{ backgroundImage: `url(${content.heroPhoto.src})` }}>
        <div className="hero-copy">
          <Editable as="h1" editing={editing} value={content.businessName} onChange={(businessName) => onChange({ ...content, businessName })} />
          <Editable as="p" editing={editing} value={content.tagline} onChange={(tagline) => onChange({ ...content, tagline })} />
          <Editable as="p" editing={editing} value={content.description} onChange={(description) => onChange({ ...content, description })} />
          <div className="hero-meta">
            <div className="hero-hours">
              <strong className="hours-heading">{content.hoursHeading}</strong>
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
        <Slideshow count={content.gallery.length} label="Studio photos" className="photo-slideshow" paused={editing}>
          {(index) => {
            const photo = content.gallery[index];
            return (
              <div className="photo-edit">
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
            );
          }}
        </Slideshow>
      </section>
      <section className="section wrap offer-block">
        <div className="offer-heading">
          <Editable as="h2" editing={editing} value={content.servicesHeading} onChange={(servicesHeading) => onChange({ ...content, servicesHeading })} />
        </div>
        <div className="offer-list">
          {content.services.map((service, index) => {
            const photo = service.photo ?? SERVICE_PHOTOS[service.id] ?? content.gallery[index % content.gallery.length];
            return (
              <article key={service.id} className={`offer-row${index % 2 === 1 ? " offer-right" : " offer-left"}`}>
                <img src={photo.src} alt={photo.alt} />
                <div>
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
                  {editing ? (
                    <PhotoPicker
                      label={`${service.name} photo`}
                      photo={photo}
                      onChange={(next) => {
                        const services = content.services.slice();
                        services[index] = { ...service, photo: next };
                        void onChange({ ...content, services });
                      }}
                    />
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
        <div className="home-reviews">
          <Editable as="h2" editing={editing} value={content.reviewsHeading} onChange={(reviewsHeading) => onChange({ ...content, reviewsHeading })} />
          <Slideshow count={homeReviews.length} pageSize={reviewPageSize} label="Reviews" className="review-slideshow" paused={editing}>
            {(index) => {
              const review = homeReviews[index];
              return (
                <article className="review">
                  <strong>{review.name}</strong>
                  <Stars rating={review.rating} />
                  <p>{review.body}</p>
                </article>
              );
            }}
          </Slideshow>
        </div>
      </section>
      <section className="section wrap">
        <Editable as="h2" editing={editing} value={content.contactHeading} onChange={(contactHeading) => onChange({ ...content, contactHeading })} />
        <Editable as="p" editing={editing} value={content.about} onChange={(about) => onChange({ ...content, about })} />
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
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState("");

  async function uploadFile(file: File | undefined) {
    if (!file) return;
    const looksLikeImage = file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif)$/i.test(file.name);
    if (!looksLikeImage || file.type === "image/svg+xml") {
      setUploadError("Choose an image file.");
      return;
    }
    setBusy(true);
    setUploadError("");
    try {
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/editor/photos", {
        method: "POST",
        credentials: "include",
        body,
      });
      const data = (await response.json().catch(() => ({}))) as { src?: string; error?: string };
      if (!response.ok || !data.src) throw new Error(data.error || "Upload failed.");
      onChange({ ...photo, src: data.src });
    } catch (caught) {
      setUploadError(caught instanceof Error ? caught.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="photo-upload">
        <span>{label}</span>
        <button className="btn-secondary" type="button" disabled={busy} onClick={() => inputRef.current?.click()}>
          {busy ? "Uploading…" : "Upload photo"}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={PHOTO_ACCEPT}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            void uploadFile(file);
          }}
        />
      </div>
      {uploadError ? <p className="photo-upload-error">{uploadError}</p> : null}
      <label>
        Photo description
        <input value={photo.alt} onChange={(event) => onChange({ ...photo, alt: event.target.value })} placeholder="What this photo shows" />
      </label>
    </div>
  );
}

function formatClock(value: string | null) {
  if (!value) return "";
  const [hourText, minuteText] = value.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return value;
  const suffix = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

function HoursList({ hours }: { hours: HoursRow[] }) {
  return (
    <table className="hours-table">
      <tbody>
        {hours.map((row) => (
          <tr key={row.weekday}>
            <td>{DAYS[row.weekday]}</td>
            <td>{row.closed ? "Closed" : `${formatClock(row.open_time)} – ${formatClock(row.close_time)}`}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function PhoneIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M7.2 3.5c.4-.4 1-.5 1.5-.3l2.2 1c.6.3.9.9.8 1.5l-.5 2.3c-.1.5-.4.9-.9 1.1l-1.2.5a12.4 12.4 0 0 0 5.3 5.3l.5-1.2c.2-.5.6-.8 1.1-.9l2.3-.5c.6-.1 1.2.2 1.5.8l1 2.2c.2.5.1 1.1-.3 1.5l-1.5 1.5c-.4.4-1 .6-1.6.5C10.8 18.4 5.6 13.2 4.2 6.6c-.1-.6.1-1.2.5-1.6z" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M3.5 6.5A1.5 1.5 0 0 1 5 5h14a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5zm1.7.7 6.8 4.6 6.8-4.6H5.2zm13.3 1.8-6.1 4.1a1 1 0 0 1-1.1 0L5.2 9v8.5h13.3z" />
    </svg>
  );
}

function dateKeyInZone(timeZone: string, date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function addDateKey(dateKey: string, days: number) {
  const [year, month, day] = dateKey.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}

function weekdayFromDateKey(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function firstOpenDay(today: string, lastDay: string, closedWeekdays: Set<number>) {
  let cursor = today;
  while (cursor <= lastDay) {
    if (!closedWeekdays.has(weekdayFromDateKey(cursor))) return cursor;
    cursor = addDateKey(cursor, 1);
  }
  return today;
}

function formatDayLabel(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

function ServiceSelect({
  value,
  options,
  onChange,
  labelledBy,
}: {
  value: string;
  options: Array<{ id: string; name: string }>;
  onChange: (id: string) => void;
  labelledBy: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.find((option) => option.id === value);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="choice-field" ref={rootRef}>
      <button
        className="choice-field-button"
        type="button"
        aria-labelledby={labelledBy}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((current) => !current)}
      >
        <span>{selected?.name ?? "Choose a service"}</span>
        <span className="choice-field-icon" aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div className="choice-menu" role="listbox" aria-labelledby={labelledBy}>
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              role="option"
              aria-selected={option.id === value}
              className="choice-option"
              onClick={() => {
                onChange(option.id);
                setOpen(false);
              }}
            >
              {option.name}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function DayCalendar({
  value,
  today,
  lastDay,
  closedWeekdays,
  onChange,
}: {
  value: string;
  today: string;
  lastDay: string;
  closedWeekdays: Set<number>;
  onChange: (date: string) => void;
}) {
  const [viewYear, setViewYear] = useState(() => Number(value.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState(() => Number(value.slice(5, 7)) - 1);
  const [monthOpen, setMonthOpen] = useState(false);
  const monthRef = useRef<HTMLDivElement>(null);
  const firstWeekday = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
  const viewMonthKey = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}`;
  const canPrev = viewMonthKey > today.slice(0, 7);
  const canNext = viewMonthKey < lastDay.slice(0, 7);
  const monthChoices = useMemo(() => {
    const choices: Array<{ key: string; year: number; month: number; label: string }> = [];
    let year = Number(today.slice(0, 4));
    let month = Number(today.slice(5, 7)) - 1;
    const lastYear = Number(lastDay.slice(0, 4));
    const lastMonth = Number(lastDay.slice(5, 7)) - 1;
    while (year < lastYear || (year === lastYear && month <= lastMonth)) {
      choices.push({
        key: `${year}-${String(month + 1).padStart(2, "0")}`,
        year,
        month,
        label: new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month, 1))),
      });
      month += 1;
      if (month > 11) {
        month = 0;
        year += 1;
      }
    }
    return choices;
  }, [today, lastDay]);

  useEffect(() => {
    if (!monthOpen) return;
    function onPointer(event: MouseEvent) {
      if (!monthRef.current?.contains(event.target as Node)) setMonthOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMonthOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [monthOpen]);

  function shiftMonth(delta: number) {
    const next = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth());
    setMonthOpen(false);
  }

  function chooseMonth(year: number, month: number) {
    setViewYear(year);
    setViewMonth(month);
    setMonthOpen(false);
  }

  return (
    <div className="day-calendar">
      <div className="day-calendar-head">
        <button className="day-calendar-nav" type="button" disabled={!canPrev} onClick={() => shiftMonth(-1)} aria-label="Previous month">
          ‹
        </button>
        <div className="day-calendar-month" ref={monthRef}>
          <button
            className="day-calendar-month-button"
            type="button"
            aria-expanded={monthOpen}
            aria-haspopup="listbox"
            onClick={() => setMonthOpen((open) => !open)}
          >
            {new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(viewYear, viewMonth, 1)))}
          </button>
          {monthOpen ? (
            <div className="day-calendar-month-menu" role="listbox" aria-label="Choose a month">
              {monthChoices.map((choice) => (
                <button
                  key={choice.key}
                  type="button"
                  role="option"
                  aria-selected={choice.key === viewMonthKey}
                  className="choice-option"
                  onClick={() => chooseMonth(choice.year, choice.month)}
                >
                  {choice.label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <button className="day-calendar-nav" type="button" disabled={!canNext} onClick={() => shiftMonth(1)} aria-label="Next month">
          ›
        </button>
      </div>
      <div className="day-calendar-week">
        {DAYS.map((day) => <span key={day}>{day.slice(0, 2)}</span>)}
      </div>
      <div className="day-calendar-grid">
        {Array.from({ length: firstWeekday }, (_, index) => <span key={`empty-${index}`} />)}
        {Array.from({ length: daysInMonth }, (_, index) => {
          const day = index + 1;
          const dateKey = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
          const closed = closedWeekdays.has(weekdayFromDateKey(dateKey));
          const outside = dateKey < today || dateKey > lastDay;
          const disabled = closed || outside;
          return (
            <button
              key={dateKey}
              type="button"
              className={`day-calendar-day${dateKey === value ? " picked" : ""}${dateKey === today ? " today" : ""}${closed ? " closed" : ""}`}
              disabled={disabled}
              onClick={() => onChange(dateKey)}
            >
              {day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function BookPage({ user, content, site }: { user: User | null; content: SiteContent; site: SitePayload }) {
  const navigate = useNavigate();
  const today = dateKeyInZone(site.settings.timeZone);
  const lastDay = addDateKey(today, site.settings.bookingHorizonDays);
  const closedWeekdays = useMemo(
    () => new Set(site.hours.filter((row) => truthy(row.closed)).map((row) => row.weekday)),
    [site.hours],
  );
  const [date, setDate] = useState(() => firstOpenDay(today, lastDay, closedWeekdays));
  const [serviceId, setServiceId] = useState(content.services[0]?.id ?? "");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [slotId, setSlotId] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    setSlotId("");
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
      <form className="form book-form" onSubmit={submit}>
        <div className="book-field">
          <div id="book-service-label">Service</div>
          <ServiceSelect
            labelledBy="book-service-label"
            value={serviceId}
            options={content.services}
            onChange={setServiceId}
          />
        </div>
        <div className="book-field">
          <div id="book-day-label">Day</div>
          <p className="book-day-label">{formatDayLabel(date)}</p>
          <DayCalendar
            value={date}
            today={today}
            lastDay={lastDay}
            closedWeekdays={closedWeekdays}
            onChange={setDate}
          />
        </div>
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
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState<number | null>(null);
  const ratingCounts = useMemo(() => {
    const counts = [5, 4, 3, 2, 1].map((value) => ({
      rating: value,
      count: reviews.filter((review) => review.rating === value).length,
    }));
    const max = Math.max(1, ...counts.map((item) => item.count));
    return { counts, max };
  }, [reviews]);
  const visibleReviews = useMemo(
    () => (filter ? reviews.filter((review) => review.rating === filter) : reviews),
    [reviews, filter],
  );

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
      <div className="review-compose">
        <div className="review-compose-main">
          {user ? (
            <form className="form" onSubmit={async (event) => {
              event.preventDefault();
              if (rating < 1) {
                setMessage("Pick a star rating.");
                return;
              }
              try {
                await api("/api/reviews", { method: "POST", body: JSON.stringify({ rating, body }) });
                setMessage(mine ? "Your review was updated." : "Thanks for the review.");
                await load();
              } catch (caught) {
                setMessage(caught instanceof Error ? caught.message : "Could not save.");
              }
            }}>
              <div className="rating-field">
                <div id="review-rating-label">Rating</div>
                <StarPicker value={rating} onChange={setRating} />
              </div>
              <label>Your review
                <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={4} />
              </label>
              <button className="btn">{mine ? "Update review" : "Post review"}</button>
            </form>
          ) : <p>Make an account to leave a review. You can keep one review and edit it later.</p>}
          {message ? <p className="notice">{message}</p> : null}
        </div>
        <div className="rating-graph" aria-label="Filter reviews by rating">
          {ratingCounts.counts.map((item) => (
            <button
              key={item.rating}
              type="button"
              className={`rating-graph-row${filter === item.rating ? " picked" : ""}`}
              aria-pressed={filter === item.rating}
              onClick={() => setFilter((current) => (current === item.rating ? null : item.rating))}
            >
              <span>{item.rating} star{item.rating === 1 ? "" : "s"}</span>
              <span className="rating-graph-track">
                <span className="rating-graph-bar" style={{ width: `${(item.count / ratingCounts.max) * 100}%` }} />
              </span>
              <span>{item.count}</span>
            </button>
          ))}
        </div>
      </div>
      {filter && visibleReviews.length === 0 ? <p className="notice">No reviews with that rating.</p> : null}
      <div className="review-list">
        {visibleReviews.map((review) => (
          <article className="review" key={review.id}>
                <strong>{review.name}</strong>
                <Stars rating={review.rating} />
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
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [bookings, setBookings] = useState<Array<{ id: string; status: string; starts_at: string; service_id: string }>>([]);

  useEffect(() => {
    if (!user) {
      setName("");
      setEmail("");
      setPassword("");
      return;
    }
    api<{ bookings: typeof bookings }>("/api/bookings/mine").then((data) => setBookings(data.bookings)).catch(() => undefined);
  }, [user]);

  async function submitAuth(kind: "signin" | "signup") {
    try {
      await api(kind === "signin" ? "/api/auth/signin" : "/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({ name, email, password }),
      });
      setName("");
      setEmail("");
      setPassword("");
      await onAuth();
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : "Could not continue.");
    }
  }

  if (!user) {
    return (
      <section className="section wrap">
        <h1>Account</h1>
        <form className="form" onSubmit={async (event) => {
          event.preventDefault();
          await submitAuth("signin");
        }}>
          <label>Name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="Jane Doe" autoComplete="name" /></label>
          <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" /></label>
          <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 8 characters" autoComplete="current-password" /></label>
          <button className="btn">Sign in</button>
        </form>
        <p className="auth-switch"><button className="btn-secondary" type="button" onClick={() => submitAuth("signup")}>Create account</button></p>
        {message ? <p className="error">{message}</p> : null}
        <p className="muted">Sample owner: owner@northline.example / owner-demo<br />Sample staff: staff@northline.example / staff-demo</p>
      </section>
    );
  }

  return (
    <section className="section wrap">
      <h1>Hello, {user.name}</h1>
      <p className="muted">{user.email}</p>
      <button className="btn-secondary" type="button" onClick={async () => {
        await api("/api/auth/signout", { method: "POST" });
        setName("");
        setEmail("");
        setPassword("");
        await onAuth();
      }}>Sign out</button>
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

function clampHorizon(value: number) {
  return Math.min(365, Math.max(1, Math.round(value)));
}

function HorizonField({ value }: { value: number }) {
  const [days, setDays] = useState(value);
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setDays(value);
    setText(String(value));
  }, [value]);
  function apply(next: number) {
    const clamped = clampHorizon(next);
    setDays(clamped);
    setText(String(clamped));
  }
  return (
    <label className="horizon-field">
      Days ahead people can book
      <div className="horizon-controls">
        <input
          type="range"
          min={1}
          max={365}
          value={days}
          aria-label="Days ahead slider"
          onChange={(event) => apply(Number(event.target.value))}
        />
        <input
          name="bookingHorizonDays"
          type="number"
          min={1}
          max={365}
          value={text}
          aria-label="Days ahead people can book"
          onChange={(event) => {
            const raw = event.target.value;
            setText(raw);
            const parsed = Number(raw);
            if (raw !== "" && Number.isFinite(parsed)) setDays(clampHorizon(parsed));
          }}
          onBlur={() => {
            const parsed = Number(text);
            apply(Number.isFinite(parsed) ? parsed : days);
          }}
        />
      </div>
    </label>
  );
}

function splitTime(value: string) {
  const [hourText, minuteText] = value.split(":");
  const hour24 = Number(hourText);
  const minute = Number(minuteText);
  const safeHour = Number.isFinite(hour24) ? hour24 : 10;
  const safeMinute = Number.isFinite(minute) ? minute : 0;
  return {
    hour12: safeHour % 12 || 12,
    minute: safeMinute,
    period: safeHour >= 12 ? "PM" as const : "AM" as const,
  };
}

function joinTime(hour12: number, minute: number, period: "AM" | "PM") {
  let hour24 = hour12 % 12;
  if (period === "PM") hour24 += 12;
  return `${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function formatTime(value: string) {
  const { hour12, minute, period } = splitTime(value);
  return `${String(hour12).padStart(2, "0")}:${String(minute).padStart(2, "0")} ${period}`;
}

function scrollChoiceIntoView(column: HTMLDivElement | null) {
  const selected = column?.querySelector<HTMLElement>("[aria-selected='true']");
  if (!column || !selected) return;
  column.scrollTop = selected.offsetTop - column.clientHeight / 2 + selected.clientHeight / 2;
}

function TimeField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const hourRef = useRef<HTMLDivElement>(null);
  const minuteRef = useRef<HTMLDivElement>(null);
  const { hour12, minute, period } = splitTime(value);

  useEffect(() => {
    if (!open) return;
    scrollChoiceIntoView(hourRef.current);
    scrollChoiceIntoView(minuteRef.current);
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, hour12, minute]);

  function choose(nextHour: number, nextMinute: number, nextPeriod: "AM" | "PM") {
    onChange(joinTime(nextHour, nextMinute, nextPeriod));
  }

  return (
    <div className="time-field" ref={rootRef}>
      <button className="time-field-button" type="button" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <span>{formatTime(value)}</span>
        <span className="time-field-icon" aria-hidden="true">▾</span>
      </button>
      {open ? (
        <div className="time-picker" role="dialog" aria-label="Choose a time">
          <div className="time-picker-col" ref={hourRef}>
            {Array.from({ length: 12 }, (_, index) => index + 1).map((hour) => (
              <button
                key={hour}
                type="button"
                className="time-picker-option"
                aria-selected={hour === hour12}
                onClick={() => choose(hour, minute, period)}
              >
                {String(hour).padStart(2, "0")}
              </button>
            ))}
          </div>
          <div className="time-picker-col" ref={minuteRef}>
            {Array.from({ length: 60 }, (_, minuteValue) => (
              <button
                key={minuteValue}
                type="button"
                className="time-picker-option"
                aria-selected={minuteValue === minute}
                onClick={() => choose(hour12, minuteValue, period)}
              >
                {String(minuteValue).padStart(2, "0")}
              </button>
            ))}
          </div>
          <div className="time-picker-col time-picker-period">
            {(["AM", "PM"] as const).map((nextPeriod) => (
              <button
                key={nextPeriod}
                type="button"
                className={`time-picker-option ${nextPeriod === period ? "is-center" : nextPeriod === "AM" ? "is-above" : "is-below"}`}
                aria-selected={nextPeriod === period}
                onClick={() => choose(hour12, minute, nextPeriod)}
              >
                {nextPeriod}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

type DayHours = {
  weekday: number;
  closed: boolean;
  open: string;
  close: string;
};

function readDays(hours: HoursRow[]): DayHours[] {
  return DAYS.map((_, weekday) => {
    const row = hours.find((item) => item.weekday === weekday);
    return {
      weekday,
      closed: Boolean(row?.closed),
      open: row?.open_time ?? "10:00",
      close: row?.close_time ?? "18:00",
    };
  });
}

function HoursEditor({ hours }: { hours: HoursRow[] }) {
  const [days, setDays] = useState(() => readDays(hours));
  const [selected, setSelected] = useState(0);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyTargets, setCopyTargets] = useState<number[]>([]);
  useEffect(() => { setDays(readDays(hours)); }, [hours]);
  const current = days[selected];

  function updateSelected(patch: Partial<DayHours>) {
    setDays((currentDays) => currentDays.map((day) => day.weekday === selected ? { ...day, ...patch } : day));
  }

  function toggleCopyTarget(weekday: number) {
    setCopyTargets((currentTargets) => currentTargets.includes(weekday)
      ? currentTargets.filter((item) => item !== weekday)
      : [...currentTargets, weekday]);
  }

  function applyCopy() {
    setDays((currentDays) => currentDays.map((day) => copyTargets.includes(day.weekday)
      ? { ...day, closed: current.closed, open: current.open, close: current.close }
      : day));
    setCopyOpen(false);
    setCopyTargets([]);
  }

  return (
    <div className="hours-editor">
      {days.map((day) => (
        <span key={day.weekday} hidden>
          {day.closed ? <input type="hidden" name={`closed-${day.weekday}`} value="1" /> : null}
          <input type="hidden" name={`open-${day.weekday}`} value={day.open} />
          <input type="hidden" name={`close-${day.weekday}`} value={day.close} />
        </span>
      ))}
      <label>Day
        <select value={selected} onChange={(event) => { setSelected(Number(event.target.value)); setCopyOpen(false); setCopyTargets([]); }}>
          {DAYS.map((day, weekday) => <option key={day} value={weekday}>{day}</option>)}
        </select>
      </label>
      <div className="hours-day">
        <div className="hours-day-head">
          <strong>{DAYS[current.weekday]}</strong>
          <div className="hours-day-actions">
            <label className="hours-closed">
              <input type="checkbox" checked={current.closed} onChange={(event) => updateSelected({ closed: event.target.checked })} />
              Closed
            </label>
            <button className="btn-secondary hours-copy-button" type="button" onClick={() => setCopyOpen((open) => !open)}>Copy</button>
          </div>
        </div>
        {copyOpen ? (
          <div className="hours-copy">
            <p>Copy {DAYS[current.weekday]} to</p>
            {DAYS.map((day, weekday) => weekday === current.weekday ? null : (
              <label key={day}>
                <input type="checkbox" checked={copyTargets.includes(weekday)} onChange={() => toggleCopyTarget(weekday)} />
                {day}
              </label>
            ))}
            <button className="btn-secondary" type="button" disabled={copyTargets.length === 0} onClick={applyCopy}>Copy to selected days</button>
          </div>
        ) : null}
        <div className="hours-day-times" hidden={current.closed}>
          <label>Opening time<TimeField value={current.open} onChange={(open) => updateSelected({ open })} /></label>
          <label>Closing time<TimeField value={current.close} onChange={(close) => updateSelected({ close })} /></label>
        </div>
      </div>
    </div>
  );
}

function OwnerSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <details className="owner-section" id={id} open>
      <summary>{title}</summary>
      <div className="owner-section-body">{children}</div>
    </details>
  );
}

let ownerVisitStarted = false;
let ownerVisitCount: number | null = null;

function OwnerPage() {
  const [data, setData] = useState<any>(null);
  const [message, setMessage] = useState("");
  const [peopleQuery, setPeopleQuery] = useState("");
  const [bookingQuery, setBookingQuery] = useState("");
  const [peopleShown, setPeopleShown] = useState(3);
  const [bookingsShown, setBookingsShown] = useState(3);
  const [newSinceView, setNewSinceView] = useState<number | null>(null);
  async function load(markViewed = false) {
    const overview = await api<{ newBookingsSinceView?: number }>("/api/owner/overview");
    setData(overview);
    if (markViewed) {
      const count = Number(overview.newBookingsSinceView ?? 0);
      ownerVisitCount = count;
      setNewSinceView(count);
      await api("/api/owner/notices/viewed", { method: "POST" });
    } else if (ownerVisitCount !== null) {
      setNewSinceView(ownerVisitCount);
    }
  }
  useEffect(() => {
    const markViewed = !ownerVisitStarted;
    ownerVisitStarted = true;
    if (ownerVisitCount !== null) setNewSinceView(ownerVisitCount);
    load(markViewed).catch((caught: Error) => setMessage(caught.message));
    return () => {
      window.setTimeout(() => {
        ownerVisitStarted = false;
        ownerVisitCount = null;
      }, 0);
    };
  }, []);
  const people = useMemo(() => {
    const query = peopleQuery.trim().toLowerCase();
    const list = data?.people ?? [];
    if (!query) return list;
    return list.filter((person: { name: string; email: string; role: string }) =>
      `${person.name} ${person.email} ${person.role}`.toLowerCase().includes(query),
    );
  }, [data, peopleQuery]);
  const recentBookings = useMemo(() => {
    const query = bookingQuery.trim().toLowerCase();
    const list = [...(data?.bookings ?? [])].sort((left: { created_at?: string; starts_at: string }, right: { created_at?: string; starts_at: string }) =>
      String(right.created_at ?? right.starts_at).localeCompare(String(left.created_at ?? left.starts_at)),
    );
    if (!query) return list;
    return list.filter((booking: { name: string; email?: string; service_id: string; status: string; starts_at: string }) => {
      const when = new Date(booking.starts_at).toLocaleString();
      return `${booking.name} ${booking.email ?? ""} ${booking.service_id} ${booking.status} ${when}`.toLowerCase().includes(query);
    });
  }, [data, bookingQuery]);
  useEffect(() => { setPeopleShown(3); }, [peopleQuery]);
  useEffect(() => { setBookingsShown(3); }, [bookingQuery]);
  if (!data) return <p className="wrap section">{message || "Loading owner page…"}</p>;
  return (
    <section className="section wrap stack owner-page">
      <h1>Owner</h1>
      <div className="owner-row">
      <OwnerSection id="owner-notices" title="Notices">
        {newSinceView === null ? <p className="muted">Checking for new bookings…</p> : newSinceView ? (
          <p className="notice">{newSinceView} new booking{newSinceView === 1 ? "" : "s"} since you last viewed this page.</p>
        ) : (
          <p className="muted">No new bookings since you last viewed this page.</p>
        )}
      </OwnerSection>
      <OwnerSection id="owner-settings" title="Hours and booking">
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
        <HorizonField value={data.settings.bookingHorizonDays} />
        <HoursEditor hours={data.hours} />
        <button className="btn">Save hours and booking rules</button>
      </form>
      </OwnerSection>
      <OwnerSection id="owner-people" title="People">
      <label className="owner-search">
        Search people
        <input
          type="search"
          value={peopleQuery}
          onChange={(event) => setPeopleQuery(event.target.value)}
          placeholder="Name, email, or role"
        />
      </label>
      {people.length === 0 ? <p className="muted">No people match that search.</p> : null}
      {people.slice(0, peopleShown).map((person: { id: string; name: string; email: string; role: string; can_edit: number }) => (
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
      {people.length > peopleShown ? <button className="btn-secondary" type="button" onClick={() => setPeopleShown((count) => count + 3)}>Show more</button> : null}
      </OwnerSection>
      <OwnerSection id="owner-bookings" title="Bookings">
      <label className="owner-search">
        Search bookings
        <input
          type="search"
          value={bookingQuery}
          onChange={(event) => setBookingQuery(event.target.value)}
          placeholder="Name, service, status, or date"
        />
      </label>
      {recentBookings.length === 0 ? <p className="muted">No bookings match that search.</p> : null}
      {recentBookings.slice(0, bookingsShown).map((booking: { id: string; name: string; starts_at: string; status: string; service_id: string }) => (
        <article className="panel" key={booking.id}>
          <div>{booking.name} · {new Date(booking.starts_at).toLocaleString()}</div>
          <div className="muted">{booking.service_id} · {booking.status}</div>
          {booking.status === "confirmed" ? <button className="btn-secondary" type="button" onClick={async () => { await api(`/api/bookings/${booking.id}/cancel`, { method: "POST" }); await load(); }}>Cancel</button> : null}
        </article>
      ))}
      {recentBookings.length > bookingsShown ? <button className="btn-secondary" type="button" onClick={() => setBookingsShown((count) => count + 3)}>Show more</button> : null}
      </OwnerSection>
      </div>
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
