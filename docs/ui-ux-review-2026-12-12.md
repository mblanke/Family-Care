# Family Hub — UI/UX review (2026-12-12)

Reviewed code: `claude/wound-log-on-live` (live line, iOS 1.3). Method: impeccable critique, dual-agent
for web (design review + detector/browser evidence, demo mode at 390x844 / 768 / 1280), design review
only for native iOS (source, no simulator). Top findings spot-checked in source.

| Surface | Heuristic score | Band |
|---|---|---|
| iOS (SwiftUI) | 25/40 | Acceptable |
| Web (React) | 21/40 | Acceptable (low end) |

**Verdict:** authored for this product (Atkinson type, clinical-neutral BP chart, "Call the ward",
never-shaming pillbox streak, wound warning box with tel: links). It goes generic in two places: the
stock form sheets on iOS and the SaaS stat-card/sidebar layer on web Today.

## Top 10 (both platforms unless noted)

1. **Parent logs into the wrong person's record (P0 web / P2 iOS).** Picker defaults to `people[0]`
   (`frontend/src/lib/personPicker.tsx:10`; iOS `PersonPicker.swift`). Mom opens BP/Meds on Dad.
   Fix: parent role defaults to `user.person_id`, label "You"; name the person on Save
   ("Save reading for Mom") and in the toast.
2. **BP reading prefilled 120/80/70, saves in one tap, steppers by 1 only (P1).**
   `BpLogView.swift:11-13`, `BpLog.tsx:91-93`. Fix: start empty, tap-to-type numeric entry, Save
   disabled until set, "Save 158/94", reset after save.
3. **No undo/edit for BP readings, notes delete in one tap, swipe-down loses sheets (P1).**
   Fix: undo in toast ~10 s; ConfirmDialog on Notes delete; `interactiveDismissDisabled` + draft
   on iOS sheets; Cancel + sessionStorage draft on web wound form.
4. **Sign out is one unconfirmed tap next to the text-size button (P1).** Parents can't get back
   past the password. Fix: move into More/admin, confirm.
5. **Text-size control wraps Large → Compact (0.78×) (P1).** Fix: parents get Standard/Large
   only; labelled "Text: Large"; clamp instead of wrap. iOS: size change rebuilds the tree and
   resets navigation (`RootView.swift .id(scale)`).
6. **Meds "due" nudges lead to a read-only screen (iOS) / pills can't be marked from Today (web)
   (P1).** Fix: put the pillbox on the parent's Today; show which pills are in each slot
   ("Breakfast: Amlodipine 5 mg").
7. **Load failures look like empty lists or endless spinners (iOS P1).** Todo/Grocery/Contacts
   show "No contacts yet." on a network error; Meds/BP/Schedule spin forever when people fail to
   load. Fix: `LoadFailedCard` with retry everywhere.
8. **Emergency wound signs can be missed (iOS P1).** A green "Entry saved" + success haptic plays
   while the Call 911 card is inserted off-screen. Fix: modal warning before dismiss, no success
   haptic when flags are set, VoiceOver announcement.
9. **Phone layout overflow (web P1).** Parent tab bar has 8 tabs → page 514 px wide at 390;
   Medications/Bills/BP spill sideways; BP "120" clipped under +; Large text → 573 px.
   Fix: 5 tabs max (Today, Meds, BP, Contacts, More); `min-w-[3.5ch]`; clamp display sizes.
10. **Keyboard focus invisible on shadcn primitives (web P1).** `focus-visible:outline-none`
    with no ring in `ui/button|checkbox|switch|select|dialog`. Fix: `focus-visible:ring-4`.

## Quick wins (< 1 hour each)
- `lib/daylight.ts:9`: hours 0–4 return "afternoon". Add `if (hour < 5) return "night"`.
- Dark mode: `.dark .glass { background: … }` wipes the Daylight gradient; hero text is ~1.4:1.
  Use `background-color`.
- Hero label "Next up · Morning" above "2:00 pm" reads as a time. Drop the daypart from the label.
- Raw ISO dates on web ("2026-12-13", "2026-12-10 14:30"). Use `formatRelative`.
- iOS banners silent to VoiceOver: post `AccessibilityNotification.Announcement`.
- iOS `BigButton` has no disabled look.
- Contrast near-misses (4.0–4.46:1): "Right now" label, unselected person chip (opacity-60),
  green "Paid" / "Breakfast" chips.
- Header "The Family …" truncates at 390 px.
- Check-in "We're doing fine today" shows for admin/family too; it can silence the parent alert.
- Demo fixture has no wounds route → Wound Log crashes in `?demo` (demo-only; also add a shape
  guard in `Wounds.tsx:345`) and the error boundary takes the nav with it. Put a boundary per
  screen.

## Bigger moves (worth a design pass)
- **Parent mode as its own thing.** Today = 3 things (pills, check-in, call), no person picker,
  no Sign out, Standard/Large only. Admin Today stays the dashboard, minus duplicated
  bills/birthdays/pickups and the non-tappable stat cards.
- **Capture flows full-screen, one step at a time, Save in thumb reach, draft survives
  interruption** (BP, care note, wound entry, which is ~25 fields on one page today).
- **Schedule:** editing one occurrence of a monthly appointment silently makes it one-off
  (iOS `ScheduleView.swift`). Ask "This one / all future". Week view should start today, not
  Sunday; "What I'm driving" lists unclaimed rides without days.
- **Consistency:** iOS sheets drop the design system (placeholder-as-label, top-bar Save);
  web Wounds is a second design system (native inputs, emoji icons, hand-rolled fetch).
  Glossary: Meds/Medications, Delete/Remove, Close/Cancel.
- **Login jargon:** "The Tailscale address of the family server" on first launch. Hide it behind
  Advanced or use an invite link/QR code.

## Full finding lists
iOS: 49 findings (F1–F49); web: 35 findings (F1–F35); detector: 6 rule types, overflow and
contrast measurements. The full agent reports are in the session transcript; the ranked items
above cover every P0/P1.
