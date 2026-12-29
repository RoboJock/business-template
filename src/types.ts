export type Role = "customer" | "staff" | "owner";

export type User = {
  id: string;
  email: string;
  name: string;
  role: Role;
  canEdit: boolean;
};

export type SitePhoto = { src: string; alt: string };

export type SiteServiceCopy = { id: string; name: string; description: string; photo?: SitePhoto };

export type ReviewFlag = { hidden: boolean; showOnHome: boolean };

export type SiteContent = {
  businessName: string;
  tagline: string;
  description: string;
  about: string;
  addressLine: string;
  cityLine: string;
  phone: string;
  email: string;
  bookButton: string;
  hoursHeading: string;
  servicesHeading: string;
  reviewsHeading: string;
  contactHeading: string;
  heroPhoto: SitePhoto;
  gallery: SitePhoto[];
  services: SiteServiceCopy[];
  reviewFlags: Record<string, ReviewFlag>;
};

export type HoursRow = {
  weekday: number;
  closed: number;
  open_time: string | null;
  close_time: string | null;
};

export type Review = {
  id: string;
  rating: number;
  body: string;
  hidden: boolean | number;
  show_on_home: boolean | number;
  updated_at: string;
  name: string;
  user_id?: string;
};

export type SitePayload = {
  content: SiteContent;
  hours: HoursRow[];
  settings: {
    slotMinutes: number;
    spotsPerSlot: number;
    bookingHorizonDays: number;
    timeZone: string;
  };
  services: Array<{ id: string; duration_minutes: number; sort_order: number }>;
  reviews: Review[];
  user: User | null;
};

export type Slot = {
  id: string;
  startsAt: string;
  endsAt: string;
  remaining: number;
  capacity: number;
  label: string;
};
