// Dev-only demo mode. Activated by visiting `?demo` (admin) or `?demo=parent`.
// Patches window.fetch with a small stateful in-memory backend so the whole app
// is clickable with sample data and NO real backend. Excluded from prod builds
// (only dynamically imported in main.tsx under import.meta.env.DEV).

function pad(n: number) {
  return String(n).padStart(2, "0");
}
function isoAt(d: Date, h: number, m: number) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(h)}:${pad(m)}:00`;
}
function shift(days: number) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d;
}

export function installDemo() {
  const role = new URLSearchParams(location.search).get("demo") === "parent" ? "parent" : "admin";
  const today = new Date();

  const people = [
    { id: 1, name: "Dad", slug: "dad", color: "#1f6feb" },
    { id: 2, name: "Mom", slug: "mom", color: "#a371f7" },
  ];
  const me = {
    user: { id: 9, username: role, display_name: role === "parent" ? "Mom" : "Alex", role, font_scale: "normal", person_id: role === "parent" ? 2 : null },
    app_display_name: "The Family Hub",
  };

  let nextId = 1000;
  let todos = [
    { id: 1, text: "Call pharmacy about refill", done: false, assignee_id: null, done_at: null },
    { id: 2, text: "Refill the water filter", done: false, assignee_id: null, done_at: null },
    { id: 3, text: "Book Dad's haircut", done: false, assignee_id: null, done_at: null },
    { id: 4, text: "Pick up dry cleaning", done: true, assignee_id: null, done_at: isoAt(today, 9, 0) },
  ];
  let grocery = [
    { id: 1, name: "Eggs", store: "costco", qty: 2, checked: false },
    { id: 2, name: "Olive oil", store: "costco", qty: 1, checked: false },
    { id: 3, name: "Milk", store: "grocery", qty: 1, checked: false },
    { id: 4, name: "Bananas", store: "either", qty: 3, checked: true },
  ];
  let contacts = [
    { id: 1, name: "Ambulance / Fire", role: "paramedics", phone: "911", address: null, notes: "Emergency only", person_id: null, is_emergency: true },
    { id: 90, name: "Alex", role: "family", phone: "555-0101", address: null, notes: null, person_id: null, is_emergency: false },
    { id: 91, name: "Sam", role: "family", phone: "555-0102", address: null, notes: null, person_id: null, is_emergency: false },
    { id: 2, name: "Dr. Lee", role: "doctor", phone: "555-0100", address: "12 Clinic Rd, Springfield", notes: "Cardiology", person_id: 1, is_emergency: false },
    { id: 3, name: "Sunrise Pharmacy", role: "pharmacist", phone: "555-0199", address: null, notes: null, person_id: null, is_emergency: false },
  ];
  let birthdays = [
    { id: 1, name: "Grandpa Joe", month: today.getMonth() + 1, day: Math.min(28, today.getDate() + 8), year: 1945 },
    { id: 2, name: "Sarah", month: today.getMonth() + 1, day: Math.min(28, today.getDate() + 20), year: 1990 },
  ];
  let bills = [
    { id: 1, name: "Hydro", holder: "Dad", cadence: "monthly", month: null, due_day_start: 20, due_day_end: 25, paid: false, next_due: isoAt(shift(6), 0, 0).slice(0, 10) },
    { id: 2, name: "House insurance", holder: null, cadence: "annual", month: 9, due_day_start: 1, due_day_end: null, paid: true, next_due: isoAt(shift(60), 0, 0).slice(0, 10) },
  ];
  let notes = [
    { id: 1, person_id: 2, author_user_id: 1, author_name: "Alex", body: "Mom's physio said to keep up the ankle exercises.", created_at: isoAt(shift(-1), 17, 30) },
  ];
  // Pillbox: slots come from the regimen below; taken-state is stateful so tapping works.
  const takenSlots = new Set<string>(["morning"]);
  const fullDays = [-6, -5, -3, -2, -1]; // which of the last 7 days were fully taken
  let checkedIn = false; // wellness check-in, stateful
  const drivers = new Map<number, string>(); // appointment_id -> claimed driver name

  // Appointments: each is a concrete occurrence with a real date near today.
  const appts = [
    { appointment_id: 1, title: "Cardiology follow-up", day: 0, h: 14, m: 0, dur: 60, location: "Dr. Lee Clinic", person_id: 1, for_both: false, needs_ride: true, monthly: true },
    { appointment_id: 2, title: "Physio", day: 0, h: 16, m: 30, dur: 45, location: "Wellness Centre", person_id: 2, for_both: false, needs_ride: false },
    { appointment_id: 3, title: "Pharmacy pickup", day: 1, h: 11, m: 0, dur: 30, location: "Sunrise Pharmacy", person_id: 1, for_both: false, needs_ride: true },
    { appointment_id: 4, title: "Family dinner", day: 2, h: 18, m: 0, dur: 120, location: "Home", person_id: null, for_both: true, needs_ride: false },
    { appointment_id: 5, title: "Dentist", day: 5, h: 9, m: 30, dur: 60, location: "Bright Smiles", person_id: 2, for_both: false, needs_ride: true },
    { appointment_id: 6, title: "Book club", day: 9, h: 19, m: 0, dur: 90, location: "Library", person_id: 2, for_both: false, needs_ride: false },
    { appointment_id: 7, title: "Eye exam", day: -3, h: 10, m: 0, dur: 45, location: "VisionCare", person_id: 1, for_both: false, needs_ride: true },
  ];
  function occ(a: (typeof appts)[number]) {
    const d = shift(a.day);
    const driver = drivers.get(a.appointment_id) ?? null;
    return {
      appointment_id: a.appointment_id,
      title: a.title,
      start: isoAt(d, a.h, a.m),
      end: isoAt(d, a.h + Math.floor((a.m + a.dur) / 60), (a.m + a.dur) % 60),
      location: a.location,
      person_id: a.person_id,
      for_both: a.for_both,
      needs_ride: a.needs_ride,
      notes: null,
      driver_user_id: driver ? me.user.id : null,
      driver_name: driver,
      recurrence: "monthly" in a && a.monthly ? "monthly" : "none",
      recur_day: "monthly" in a && a.monthly ? d.getDate() : null,
      series_start: "monthly" in a && a.monthly ? isoAt(new Date(d.getFullYear(), d.getMonth() - 2, d.getDate()), a.h, a.m) : isoAt(d, a.h, a.m),
    };
  }
  const allOccurrences = () => appts.map(occ);

  const meds = {
    regimen: [
      { id: 9, name: "Amlodipine", dose: "5 mg", slot: "morning", times: { morning: 1 }, purpose: "Blood pressure", prescriber: "Dr. Lee", prn: false, active: true, pack_pickup: null },
      { id: 10, name: "Atorvastatin", dose: "20 mg", slot: "bedtime", times: { bedtime: 1 }, purpose: "Cholesterol", prescriber: "Dr. Lee", prn: false, active: true, pack_pickup: null },
      { id: 11, name: "Acetaminophen", dose: "500 mg", slot: "noon", times: {}, purpose: "Pain, as needed", prescriber: null, prn: true, active: true, pack_pickup: null },
    ],
    history: [
      { id: 1, change_type: "added", summary: "Started Amlodipine 5 mg (morning)", reason: null, recorded_at: isoAt(shift(-30), 10, 0), medication_id: 9 },
      { id: 2, change_type: "dose", summary: "Atorvastatin 10 mg → 20 mg", reason: "Dr. Lee increased", recorded_at: isoAt(shift(-12), 15, 0), medication_id: 10 },
    ],
  };
  const bp = {
    readings: [
      { id: 1, systolic: 134, diastolic: 84, pulse: 72, taken_at: isoAt(shift(-10), 9, 0), note: null, status: null, recorded_by: 1 },
      { id: 2, systolic: 129, diastolic: 81, pulse: 70, taken_at: isoAt(shift(-7), 9, 0), note: null, status: null, recorded_by: 1 },
      { id: 3, systolic: 131, diastolic: 82, pulse: 74, taken_at: isoAt(shift(-4), 9, 0), note: null, status: null, recorded_by: 1 },
      { id: 4, systolic: 126, diastolic: 79, pulse: 68, taken_at: isoAt(shift(-1), 9, 0), note: null, status: null, recorded_by: 1 },
    ],
    target: null,
  };
  const accounts = [
    { id: 1, username: "alex", display_name: "Alex", role: "admin", person_id: null, active: true },
    { id: 2, username: "mom", display_name: "Mom", role: "parent", person_id: 2, active: true },
    { id: 3, username: "sam", display_name: "Sam", role: "family", person_id: null, active: true },
  ];

  const J = (data: unknown, status = 200) =>
    Promise.resolve(new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } }));

  const openTodos = () => todos.filter((t) => !t.done);
  const demoSlots = () => [
    { slot: "morning", due: true, taken: takenSlots.has("morning") },
    { slot: "bedtime", due: true, taken: takenSlots.has("bedtime") },
  ];

  const orig = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, opts?: RequestInit) => {
    const u = (typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url) || "";
    const m = (opts?.method || "GET").toUpperCase();
    const body = opts?.body ? JSON.parse(opts.body as string) : {};
    const path = u.split("?")[0];
    let mm: RegExpMatchArray | null;

    if (!u.includes("/api")) return orig(input as RequestInfo, opts);

    // auth
    if (path.endsWith("/api/auth/me")) return J(me);
    if (path.endsWith("/api/auth/logout")) return J({}, 200);
    if (path.includes("/api/auth/me/font-scale")) {
      me.user.font_scale = body.font_scale;
      return J({}, 200);
    }

    // people
    if (path.endsWith("/api/people")) return J(people);

    // today
    if (path.endsWith("/api/today")) {
      const occ0 = allOccurrences().filter((o) => o.start.slice(0, 10) === isoAt(today, 0, 0).slice(0, 10));
      return J({
        appointments: occ0.sort((a, b) => a.start.localeCompare(b.start)),
        rides_today: occ0.filter((o) => o.needs_ride),
        open_todos: openTodos(),
        upcoming_birthdays: [{ birthday_id: 1, name: "Grandpa Joe", next_date: isoAt(shift(8), 0, 0).slice(0, 10), days_until: 8, turning: today.getFullYear() - 1945 }],
        bills_due: bills.filter((b) => !b.paid).map((b) => ({ id: b.id, name: b.name, holder: b.holder, day_label: `${b.due_day_start}th–${b.due_day_end}th` })),
        med_pickups_due: [{ person_id: 1, person_name: "Dad", next_pickup: isoAt(shift(1), 0, 0).slice(0, 10) }],
        new_notes_count: notes.length,
        checked_in_today: checkedIn,
      });
    }

    // app config: no LLM/push in the demo; weather is mocked so the chip shows.
    if (path.endsWith("/api/config")) {
      return J({ voice_enabled: false, scan_enabled: false, push_enabled: false, vapid_public_key: "", weather_enabled: true });
    }

    // wellness check-in (stateful)
    if (path.endsWith("/api/checkin")) {
      checkedIn = true;
      return J({ ok: true, checked_in_today: true });
    }

    // weather chip
    if (path.endsWith("/api/weather")) {
      return J({ temp: 21, condition: "Partly cloudy", high: 24, low: 15 });
    }

    // family photos: empty in the demo (the <img> tag bypasses this fetch shim,
    // so listing fake ids would only render broken images).
    if (path.endsWith("/api/photos")) return J([]);

    // ride claiming (stateful)
    if ((mm = path.match(/\/api\/appointments\/(\d+)\/ride-claim/))) {
      const id = +mm[1];
      if (body.claim) drivers.set(id, me.user.display_name);
      else drivers.delete(id);
      return J({ ok: true, driver_user_id: body.claim ? me.user.id : null });
    }

    // care feed — a calm sample of the "needs attention" list
    if (path.endsWith("/api/care/feed")) {
      return J({
        nudges: [
          { key: "meds_due:1:morning", kind: "meds_due", title: "Dad's breakfast pills", body: "Not marked taken yet today.", priority: 1, person_id: 1, deep_link: "/?tab=meds" },
          { key: "bill_due:1", kind: "bill_due", title: "Hydro bill window", body: "Due the 20th–25th.", priority: 4, person_id: null, deep_link: "/?tab=bills" },
        ],
      });
    }

    // pillbox (stateful) + adherence strip
    if ((mm = path.match(/\/api\/people\/\d+\/med-admin\/(\w+)$/)) && m === "DELETE") {
      takenSlots.delete(mm[1]);
      return J({ on: isoAt(today, 0, 0).slice(0, 10), slots: demoSlots() });
    }
    if (path.match(/\/api\/people\/\d+\/med-admin$/)) {
      if (m === "POST") takenSlots.add(body.slot);
      return J({ on: isoAt(today, 0, 0).slice(0, 10), slots: demoSlots() });
    }
    if (path.match(/\/api\/people\/\d+\/med-adherence$/)) {
      return J({
        days: Array.from({ length: 7 }, (_, i) => {
          const offset = i - 6; // oldest first, ending today
          const full = fullDays.includes(offset);
          const takenToday = takenSlots.size;
          return {
            on: isoAt(shift(offset), 0, 0).slice(0, 10),
            due: 2,
            taken: offset === 0 ? takenToday : full ? 2 : 1,
          };
        }),
      });
    }
    if (path.endsWith("/api/med-pickups")) {
      return J([{ person_id: 1, person_name: "Dad", cadence: "monthly", next_pickup: isoAt(shift(1), 0, 0).slice(0, 10), active: true }]);
    }

    // bills
    if ((mm = path.match(/\/api\/bills\/(\d+)\/paid/))) {
      const b = bills.find((x) => x.id === +mm![1]);
      if (b) b.paid = body.paid;
      return J({});
    }
    if ((mm = path.match(/\/api\/bills\/(\d+)$/)) && m === "DELETE") {
      bills = bills.filter((x) => x.id !== +mm![1]);
      return J({}, 204);
    }
    if (path.endsWith("/api/bills")) {
      if (m === "POST") {
        bills.push({ id: nextId++, paid: false, next_due: isoAt(shift(20), 0, 0).slice(0, 10), month: null, due_day_end: null, holder: null, ...body });
        return J({});
      }
      return J(bills);
    }

    // notes
    if ((mm = path.match(/\/api\/notes\/(\d+)$/)) && m === "DELETE") {
      notes = notes.filter((n) => n.id !== +mm![1]);
      return J({}, 204);
    }
    if ((mm = path.match(/\/api\/people\/(\d+)\/notes$/))) {
      const pid = +mm[1];
      if (m === "POST") {
        notes.push({ id: nextId++, person_id: pid, author_user_id: me.user.id, author_name: me.user.display_name, body: body.body, created_at: isoAt(today, today.getHours(), today.getMinutes()) });
        return J({});
      }
      return J(notes.filter((n) => n.person_id === pid));
    }

    // appointments range
    if (path.endsWith("/api/appointments") && m === "GET") {
      const sp = new URLSearchParams(u.split("?")[1] || "");
      const start = sp.get("start") || "0000";
      const end = sp.get("end") || "9999";
      return J(allOccurrences().filter((o) => o.start >= start && o.start <= end));
    }
    if (path.endsWith("/api/appointments") && m === "POST") return J({ ...occ(appts[0]), appointment_id: nextId++ });
    if (path.match(/\/api\/appointments\/\d+/)) return J({ ok: true });

    // week
    if (path.endsWith("/api/week")) {
      const start = new Date(today); // server default: the 7 days starting today
      const days = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(start);
        d.setDate(d.getDate() + i);
        const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        return { date: iso, appointments: allOccurrences().filter((o) => o.start.slice(0, 10) === iso) };
      });
      const inWeek = new Set(days.map((d) => d.date));
      return J({ week_start: days[0].date, days, driver_runs: allOccurrences().filter((o) => o.needs_ride && inWeek.has(o.start.slice(0, 10))) });
    }

    // todos
    if ((mm = path.match(/\/api\/todos\/(\d+)\/done/))) {
      const t = todos.find((x) => x.id === +mm![1]);
      if (t) t.done = body.done;
      return J({});
    }
    if ((mm = path.match(/\/api\/todos\/(\d+)$/)) && m === "DELETE") {
      todos = todos.filter((x) => x.id !== +mm![1]);
      return J({}, 204);
    }
    if (path.endsWith("/api/todos")) {
      if (m === "POST") {
        todos.push({ id: nextId++, text: body.text, done: false, assignee_id: null, done_at: null });
        return J({});
      }
      return J(todos);
    }

    // grocery
    if ((mm = path.match(/\/api\/grocery\/(\d+)\/check/))) {
      const g = grocery.find((x) => x.id === +mm![1]);
      if (g) g.checked = body.checked;
      return J({});
    }
    if ((mm = path.match(/\/api\/grocery\/(\d+)\/qty/))) {
      const g = grocery.find((x) => x.id === +mm![1]);
      if (g) g.qty = body.qty;
      return J({});
    }
    if (path.endsWith("/api/grocery/clear-checked")) {
      grocery = grocery.filter((g) => !g.checked);
      return J({});
    }
    if (path.includes("/api/grocery")) {
      if (m === "POST") {
        grocery.push({ id: nextId++, name: body.name, store: body.store, qty: 1, checked: false });
        return J({});
      }
      const store = new URLSearchParams(u.split("?")[1] || "").get("store") || "all";
      return J(store === "all" ? grocery : grocery.filter((g) => g.store === store));
    }

    // contacts
    if ((mm = path.match(/\/api\/contacts\/(\d+)$/)) && m === "DELETE") {
      contacts = contacts.filter((c) => c.id !== +mm![1]);
      return J({}, 204);
    }
    if (path.endsWith("/api/contacts")) {
      if (m === "POST") {
        contacts.push({ id: nextId++, ...body });
        return J({});
      }
      return J(contacts);
    }

    // birthdays
    if ((mm = path.match(/\/api\/birthdays\/(\d+)$/)) && m === "DELETE") {
      birthdays = birthdays.filter((b) => b.id !== +mm![1]);
      return J({}, 204);
    }
    if (path.endsWith("/api/birthdays")) {
      if (m === "POST") {
        birthdays.push({ id: nextId++, ...body });
        return J({});
      }
      return J(birthdays);
    }

    // medications / bp / accounts (read-only sample; writes accepted)
    if (path.includes("/medications")) return m === "GET" ? J(meds) : J({});
    if ((mm = path.match(/\/api\/bp\/(\d+)$/)) && m === "DELETE") {
      bp.readings = bp.readings.filter((r) => r.id !== +mm![1]);
      return J({ ok: true });
    }
    if (path.match(/\/api\/people\/\d+\/bp$/) && m === "POST") {
      const r = { id: nextId++, systolic: body.systolic, diastolic: body.diastolic, pulse: body.pulse ?? null, taken_at: isoAt(new Date(), new Date().getHours(), new Date().getMinutes()), note: null, status: null, recorded_by: me.user.id };
      bp.readings.push(r);
      return J(r);
    }
    if (path.includes("/bp")) return m === "GET" ? J(bp) : J({});

    // wound log: one sample wound with an empty history, enough to click through.
    if (path.endsWith("/api/wounds/signs")) {
      return J([
        { key: "spreading_redness", label: "Redness spreading away from the wound", level: "same_day" },
        { key: "fever", label: "Fever or chills", level: "emergency" },
      ]);
    }
    if ((mm = path.match(/\/api\/people\/(\d+)\/wounds$/))) {
      return J(+mm[1] === 1 ? [{ id: 1, person_id: 1, site: "sole of foot, under big toe", laterality: "right", first_noticed: isoAt(shift(-20), 0, 0).slice(0, 10), cause: "Pressure", care_plan: "Foam dressing every 2 days; offloading boot.", status: "open", healed_at: null, created_at: isoAt(shift(-20), 9, 0) }] : []);
    }
    if (path.match(/\/api\/wounds\/\d+$/) && m === "GET") return J({ entries: [] });
    if (path.endsWith("/api/accounts")) return m === "GET" ? J(accounts) : J({});

    return J({}, 200);
  };

  // Friendly banner so it's obvious this is sample data.
  const note = document.createElement("div");
  note.textContent = "Demo mode — sample data, no backend";
  note.style.cssText =
    "position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:9999;background:#0a5570;color:#fff;font:600 11px/1.3 system-ui,sans-serif;padding:0 8px;white-space:nowrap;border-radius:0 0 8px 8px;cursor:pointer;opacity:.9";
  // Small, top corner, and tap to dismiss — so it never sits over content.
  note.title = "Tap to hide";
  note.addEventListener("click", () => note.remove());
  setTimeout(() => document.body.appendChild(note), 300);
}
