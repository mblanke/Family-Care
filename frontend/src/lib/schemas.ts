// Shared zod schemas for the add/edit forms. Messages are written for the
// person filling the form ("Pick a date"), not for a validator log.
import { z } from "zod";

const dayOk = (v: string) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 31;
};

export const apptSchema = z.object({
  title: z.string().trim().min(1, "Give the appointment a title."),
  date: z.string().min(1, "Pick a date."),
  startTime: z.string().min(1, "Pick a start time."),
  endTime: z.string(),
  location: z.string(),
  personMode: z.union([z.literal("both"), z.number()]),
  needsRide: z.boolean(),
  monthly: z.boolean(),
  notes: z.string(),
});
export type ApptForm = z.infer<typeof apptSchema>;

export const billSchema = z
  .object({
    name: z.string().trim().min(1, "Give the bill a name."),
    holder: z.string(),
    cadence: z.enum(["monthly", "annual"]),
    month: z.string(),
    due_day_start: z.string().min(1, "Enter the day it's due.").refine(dayOk, "Day must be 1–31."),
    due_day_end: z.string().refine((v) => v === "" || dayOk(v), "Day must be 1–31."),
  })
  .superRefine((f, ctx) => {
    if (f.cadence === "annual" && !f.month) {
      ctx.addIssue({ code: "custom", path: ["month"], message: "Pick the month it's due." });
    }
  });
export type BillForm = z.infer<typeof billSchema>;

export const contactSchema = z.object({
  name: z.string().trim().min(1, "Enter a name."),
  phone: z.string().trim().min(3, "Enter a phone number."),
  role: z.string(),
  address: z.string(),
  is_emergency: z.boolean(),
});
export type ContactForm = z.infer<typeof contactSchema>;
