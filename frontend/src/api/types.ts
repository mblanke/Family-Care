// api/types.ts
export interface Occurrence {
  appointment_id: number;
  title: string;
  start: string;
  end: string | null;
  location: string | null;
  person_id: number | null;
  for_both: boolean;
  needs_ride: boolean;
  notes: string | null;
  driver_user_id: number | null;
  driver_name: string | null;
  /** The series this occurrence belongs to. Edits and cancels apply to the whole series. */
  recurrence?: "none" | "monthly";
  recur_day?: number | null;
  /** First start of the series; sent back as `start` when editing so the anchor stays put. */
  series_start?: string | null;
}
export interface Todo {
  id: number;
  text: string;
  done: boolean;
  assignee_id: number | null;
  done_at: string | null;
}
export interface GroceryItem {
  id: number;
  name: string;
  store: "costco" | "grocery" | "either";
  qty: number;
  checked: boolean;
}
export interface Upcoming {
  birthday_id: number;
  name: string;
  next_date: string;
  days_until: number;
  turning: number | null;
}
export interface Note { id: number; person_id: number; author_user_id: number; author_name: string; body: string; created_at: string; }
export interface Bill { id: number; name: string; holder: string | null; cadence: "monthly" | "annual"; month: number | null; due_day_start: number; due_day_end: number | null; active: boolean; next_due: string; paid: boolean; }
export interface BillDue { id: number; name: string; holder: string | null; next_due: string; day_label: string; }
export interface PickupDue { person_id: number; person_name: string; next_pickup: string; }
export interface MedPickup { id: number; person_id: number; cadence: "weekly" | "biweekly" | "monthly"; next_pickup: string; active: boolean; }
export interface TodayData {
  appointments: Occurrence[];
  rides_today: Occurrence[];
  open_todos: Todo[];
  upcoming_birthdays: Upcoming[];
  new_notes_count: number;
  bills_due: BillDue[];
  med_pickups_due: PickupDue[];
  checked_in_today: boolean;
}
export interface WeekDay {
  date: string;
  appointments: Occurrence[];
}
export interface WeekData {
  week_start: string;
  days: WeekDay[];
  driver_runs: Occurrence[];
}
export interface Birthday {
  id: number;
  name: string;
  month: number;
  day: number;
  year: number | null;
}
export interface PersonApi {
  id: number;
  name: string;
  slug: string;
  color: string;
}
export type NudgeKind =
  | "meds_due" | "ride_tomorrow" | "bp_out_of_range" | "bp_stale"
  | "bill_due" | "pickup_due" | "note_unack" | "checkin_missing";
export interface Nudge {
  key: string;
  kind: NudgeKind;
  title: string;
  body: string;
  priority: number;
  person_id: number | null;
  deep_link: string | null;
}
export interface CareFeed { nudges: Nudge[]; }
export interface SlotStatus { slot: string; due: boolean; taken: boolean; }
export interface DayAdmin { on: string; slots: SlotStatus[]; }
export interface FamilyPhoto { id: number; caption: string | null; created_at: string; }
export interface Weather { temp: number; condition: string; high: number; low: number; }

export interface Contact {
  id: number;
  name: string;
  role: string;
  phone: string;
  address: string | null;
  notes: string | null;
  person_id: number | null;
  is_emergency: boolean;
}
