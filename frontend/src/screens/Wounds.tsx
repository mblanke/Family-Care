// Wounds.tsx — wound log: dated photos + structured observations for the wound-care team.
// CLINICAL BOUNDARY: the app records what a person saw. It never grades, scores or reads a
// photo. The only "call someone" wording comes from warning signs a person ticks, using
// fixed text from the server (backend/app/services/wound_signs.py).
import { useEffect, useState, useCallback } from "react";
import { Check, Phone, Plus, TriangleAlert } from "lucide-react";
import { api } from "../api/client";
import { usePersonPicker } from "../lib/personPicker";
import { useAuth } from "../lib/auth";
import { Button } from "../components/Button";
import { Confirmation } from "../components/Confirmation";
import { WoundChart } from "../components/WoundChart";
import { ErrorState, ListSkeleton } from "../components/QueryState";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { formatDate, formatDateTime } from "../lib/format";

export interface Wound {
  id: number; person_id: number; site: string; laterality: "left" | "right" | "na";
  first_noticed: string | null; cause: string | null; care_plan: string | null;
  status: "open" | "healed"; healed_at: string | null; created_at: string;
}
export interface Flags { level: "none" | "same_day" | "emergency"; message: string | null; reasons: string[]; }
export interface Entry {
  id: number; recorded_at: string; source: "caregiver" | "clinic";
  length_cm: number | null; width_cm: number | null; depth_cm: number | null; area_cm2: number | null;
  tissue: string | null; drainage_amount: string | null; drainage_colour: string | null;
  odour: boolean | null; redness: boolean | null; redness_cm: number | null; warmth: boolean | null;
  swelling: boolean | null; maceration: boolean | null; pain: number | null; temp_c: number | null;
  glucose_mmol: number | null; dressing: string | null; offloading_worn: boolean | null;
  signs: string[]; clinician_note: string | null; note: string | null;
  flags: Flags; photos: { id: number; kind: string }[];
}
interface Sign { key: string; label: string; level: "same_day" | "emergency"; }
interface Contact { id: number; name: string; phone: string; person_id: number | null; is_emergency: boolean; }

export const PHOTO_STEPS = [
  "Take it at the dressing change your care team scheduled — never remove a dressing just for a photo.",
  "After cleaning, before the new dressing goes on.",
  "Put a paper ruler next to the wound, with today's date written on it.",
  "Hold the camera straight on, about 30–50 cm away. Then take one wider shot showing where it is on the foot.",
  "Same room and lighting each time, plain background, no faces.",
];

const TISSUE: [string, string][] = [
  ["closed", "Closed / healed over"], ["epithelial", "Pink new skin"], ["granulation", "Red, moist (granulation)"],
  ["slough", "Yellow or stringy (slough)"], ["necrotic", "Black or hard (necrotic)"],
];
const AMOUNT: [string, string][] = [["none", "None"], ["light", "Light"], ["moderate", "Moderate"], ["heavy", "Heavy"]];
const COLOUR: [string, string][] = [["clear", "Clear"], ["bloody", "Bloody"], ["yellow_green", "Yellow-green"], ["other", "Other"]];
const SIDE: Record<string, string> = { left: "Left", right: "Right", na: "" };

export const woundTitle = (w: Pick<Wound, "site" | "laterality">) =>
  [SIDE[w.laterality], w.site].filter(Boolean).join(" ");

/** Local wall-clock "yyyy-MM-ddTHH:mm:ss" (the app shows times verbatim; the server default is UTC). */
export function localIso(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** "" → null, otherwise a number (or null when it is not one). */
export function numOrNull(text: string): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const input = "field rounded-square px-3 min-h-touch text-base font-normal";
const label = "flex flex-col gap-1 text-base font-bold";

async function uploadPhoto(entryId: number, kind: "closeup" | "context", file: File) {
  const fd = new FormData();
  fd.append("file", file);
  const res = await fetch(`/api/wounds/entries/${entryId}/photos?kind=${kind}`, {
    method: "POST", credentials: "include", body: fd,
  });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).detail ?? "Photo upload failed");
}

/** Fixed wording for ticked warning signs, with who to call. Stays until dismissed. */
export function WarningBox({ flags, contacts, onClose }: { flags: Flags; contacts: Contact[]; onClose?: () => void }) {
  if (flags.level === "none") return null;
  const emergency = flags.level === "emergency";
  const list = contacts.filter(c => (emergency ? c.is_emergency : true));
  return (
    <section role="alert" className="glass rounded-card border-4 border-ink p-5 flex flex-col gap-3">
      <h3 className="text-big font-bold">
        <TriangleAlert className="mr-2 inline h-7 w-7 align-[-0.2em]" aria-hidden />{emergency ? "Emergency signs ticked" : "Signs to report today"}
      </h3>
      <p className="text-base font-bold">{flags.message}</p>
      <ul className="list-disc pl-6 text-base">{flags.reasons.map(r => <li key={r}>{r}</li>)}</ul>
      {emergency && (
        <a href="tel:911" className="min-h-touch px-5 rounded-pill btn-danger text-base font-bold inline-flex items-center gap-2 self-start"><Phone className="h-5 w-5" aria-hidden /> Call 911</a>
      )}
      {list.map(c => (
        <a key={c.id} href={`tel:${c.phone.replace(/[^0-9+]/g, "")}`}
           className="min-h-touch px-4 rounded-pill chrome text-base font-bold inline-flex items-center gap-2 self-start">
          <Phone className="h-5 w-5 shrink-0" aria-hidden /> {c.name} — {c.phone}
        </a>
      ))}
      <p className="text-base italic">
        A general checklist, not a diagnosis. Your own care team's instructions come first.
      </p>
      {onClose && <div><Button onClick={onClose}>I've seen this</Button></div>}
    </section>
  );
}

interface Draft { f: Record<string, string>; checks: Record<string, boolean>; ticked: string[]; clinic: boolean }
// Keyed by user too, so an expired session that someone else signs into never shows the last draft.
const draftKey = (userId: number | undefined, woundId: number) => `fh.wound.draft.${userId ?? "anon"}.${woundId}`;
function readDraft(userId: number | undefined, woundId: number): Partial<Draft> {
  try { return JSON.parse(sessionStorage.getItem(draftKey(userId, woundId)) ?? "{}"); } catch { return {}; }
}

function EntryForm({ wound, signs, onSaved, onCancel }: {
  wound: Wound; signs: Sign[]; onSaved: (e: Entry, photoError: string | null) => void; onCancel: () => void;
}) {
  // The typed fields survive a tab switch or the idle return-to-Today.
  // shortcut: photos aren't kept in the draft (File objects can't go in sessionStorage); use IndexedDB if that bites.
  const { user } = useAuth();
  const [draft] = useState(() => readDraft(user?.id, wound.id));
  const [f, setF] = useState<Record<string, string>>(draft.f ?? {});
  const [checks, setChecks] = useState<Record<string, boolean>>(draft.checks ?? {});
  const [ticked, setTicked] = useState<string[]>(draft.ticked ?? []);
  const [clinic, setClinic] = useState(draft.clinic ?? false);
  useEffect(() => {
    try { sessionStorage.setItem(draftKey(user?.id, wound.id), JSON.stringify({ f, checks, ticked, clinic })); } catch { /* not kept */ }
  }, [user?.id, wound.id, f, checks, ticked, clinic]);
  // Restored values hidden in a closed "More details" would be submitted unseen — open it.
  const draftHasMore = Object.entries(draft.f ?? {}).some(([k, v]) => k !== "length_cm" && k !== "width_cm" && v.trim() !== "")
    || Object.values(draft.checks ?? {}).some(Boolean) || draft.clinic === true;
  const clearDraft = () => { try { sessionStorage.removeItem(draftKey(user?.id, wound.id)); } catch { /* none */ } };
  const [closeup, setCloseup] = useState<File | null>(null);
  const [context, setContext] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF(prev => ({ ...prev, [k]: e.target.value }));
  const check = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setChecks(prev => ({ ...prev, [k]: e.target.checked }));
  const text = (k: string) => (f[k] ?? "").trim() || null;

  async function save() {
    for (const [k, name] of [["length_cm", "Length"], ["width_cm", "Width"], ["depth_cm", "Depth"],
      ["redness_cm", "Redness distance"], ["temp_c", "Temperature"], ["glucose_mmol", "Glucose"], ["pain", "Pain"]]) {
      if ((f[k] ?? "").trim() !== "" && numOrNull(f[k]) == null) { setError(`${name} must be a number.`); return; }
    }
    const pain = numOrNull(f.pain ?? "");
    if (pain != null && (pain < 0 || pain > 10)) { setError("Pain must be between 0 and 10."); return; }
    setBusy(true); setError(null);
    try {
      const entry = await api.post<Entry>(`/api/wounds/${wound.id}/entries`, {
        recorded_at: localIso(),
        source: clinic ? "clinic" : "caregiver",
        length_cm: numOrNull(f.length_cm ?? ""), width_cm: numOrNull(f.width_cm ?? ""),
        depth_cm: clinic ? numOrNull(f.depth_cm ?? "") : null,
        tissue: text("tissue"), drainage_amount: text("drainage_amount"), drainage_colour: text("drainage_colour"),
        // An unticked box means "not recorded", never "no": only a tick is a statement.
        odour: checks.odour ? true : null, redness: checks.redness ? true : null,
        redness_cm: checks.redness ? numOrNull(f.redness_cm ?? "") : null,
        warmth: checks.warmth ? true : null, swelling: checks.swelling ? true : null,
        maceration: checks.maceration ? true : null,
        pain: pain == null ? null : Math.round(pain), temp_c: numOrNull(f.temp_c ?? ""), glucose_mmol: numOrNull(f.glucose_mmol ?? ""),
        dressing: text("dressing"), offloading_worn: f.offloading === "yes" ? true : f.offloading === "no" ? false : null,
        signs: ticked, clinician_note: clinic ? text("clinician_note") : null, note: text("note"),
      });
      // The entry is saved even if a photo fails; say so rather than losing the observation.
      let photoError: string | null = null;
      for (const [kind, file] of [["closeup", closeup], ["context", context]] as const) {
        if (file == null) continue;
        try { await uploadPhoto(entry.id, kind, file); }
        catch (x) { photoError = `Entry saved, but a photo was not: ${(x as Error).message}`; }
      }
      clearDraft();
      onSaved(entry, photoError);
    } catch (x) {
      setError(`Could not save the entry: ${(x as Error).message}`);
    } finally { setBusy(false); }
  }

  const tick = (label: string, k: string) => (
    <label className="text-base flex items-center gap-2">
      <input type="checkbox" className="w-6 h-6" checked={checks[k] ?? false} onChange={check(k)} />{label}
    </label>
  );
  const select = (title: string, k: string, options: [string, string][]) => (
    <label className={label}>{title}
      <select className={input} value={f[k] ?? ""} onChange={set(k)}>
        <option value="">Not recorded</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>
  );
  const number = (title: string, k: string, hint: string) => (
    <label className={label}>{title}
      <input className={`${input} w-40`} inputMode="decimal" placeholder={hint} value={f[k] ?? ""} onChange={set(k)} />
    </label>
  );

  return (
    <section className="glass rounded-card p-5 flex flex-col gap-5">
      <h3 className="text-big font-bold">New entry</h3>
      {error != null && <p role="alert" className="text-base font-bold text-danger">{error}</p>}

      <div className="flex flex-col gap-2">
        <h4 className="text-base font-bold">Photos — same way every time</h4>
        <ol className="list-decimal pl-6 text-base">{PHOTO_STEPS.map(s => <li key={s}>{s}</li>)}</ol>
        <label className={label}>Close-up photo
          <input type="file" accept="image/*" capture="environment" className="text-base font-normal"
                 onChange={e => setCloseup(e.target.files?.[0] ?? null)} />
        </label>
        <label className={label}>Wider photo (where on the foot)
          <input type="file" accept="image/*" capture="environment" className="text-base font-normal"
                 onChange={e => setContext(e.target.files?.[0] ?? null)} />
        </label>
      </div>

      <div className="flex flex-wrap gap-4">
        {number("Length (cm) — longest, heel-to-toe direction", "length_cm", "e.g. 2.0")}
        {number("Width (cm) — widest, across", "width_cm", "e.g. 1.5")}
      </div>
      <fieldset className="well rounded-square p-4 flex flex-col gap-2">
        <legend className="text-base font-bold px-2">Warning signs — tick any you see</legend>
        {signs.length === 0 && (
          <p className="text-base font-bold text-danger">
            The warning-sign list could not be loaded. Reload the page before saving an entry.
          </p>
        )}
        {signs.map(s => (
          <label key={s.key} className="text-base flex items-center gap-2">
            <input type="checkbox" className="w-6 h-6" checked={ticked.includes(s.key)}
                   onChange={e => setTicked(t => e.target.checked ? [...t, s.key] : t.filter(k => k !== s.key))} />
            {s.label}
          </label>
        ))}
      </fieldset>

      {/* shortcut: native inputs/checkboxes kept (styled with .field) rather than migrated to
          ui primitives; migrate when the form is split into steps. */}
      <details open={draftHasMore || undefined}>
        <summary className="flex min-h-touch cursor-pointer items-center text-base font-bold text-primary">More details (wound bed, drainage, pain, dressing, notes)</summary>
        <div className="mt-3 flex flex-col gap-5">
          <div className="flex flex-wrap gap-4">
            {select("Wound bed looks", "tissue", TISSUE)}
            {select("Drainage amount", "drainage_amount", AMOUNT)}
            {select("Drainage colour", "drainage_colour", COLOUR)}
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-3 items-center">
            {tick("Odour", "odour")}{tick("Redness around it", "redness")}
            {checks.redness && number("How far from the edge (cm)", "redness_cm", "e.g. 1")}
            {tick("Warm to touch", "warmth")}{tick("Swelling", "swelling")}{tick("White, soggy skin", "maceration")}
          </div>
          <div className="flex flex-wrap gap-4">
            {number("Pain 0–10", "pain", "0–10")}
            {number("Temperature (°C)", "temp_c", "e.g. 36.8")}
            {number("Blood glucose (mmol/L)", "glucose_mmol", "e.g. 7.2")}
          </div>
          {select("Offloading boot/shoe worn as prescribed", "offloading", [["yes", "Yes"], ["no", "No"]])}
          <label className={label}>Dressing applied
            <input className={input} value={f.dressing ?? ""} onChange={set("dressing")} placeholder="e.g. foam dressing" />
          </label>

          <label className="text-base flex items-center gap-2 font-bold">
            <input type="checkbox" className="w-6 h-6" checked={clinic} onChange={e => setClinic(e.target.checked)} />
            This entry records a clinic or nurse visit
          </label>
          {clinic && (
            <div className="flex flex-col gap-3">
              {number("Depth (cm) — as measured by the clinician", "depth_cm", "e.g. 0.3")}
              <label className={label}>What the clinician said (grade, findings, instructions)
                <textarea className="field rounded-square p-3 text-base font-normal" rows={2}
                          value={f.clinician_note ?? ""} onChange={set("clinician_note")} />
              </label>
            </div>
          )}
          <label className={label}>Notes
            <textarea className="field rounded-square p-3 text-base font-normal" rows={2} value={f.note ?? ""} onChange={set("note")} />
          </label>
        </div>
      </details>
      <div className="flex flex-wrap gap-touch">
        <Button onClick={() => void save()} disabled={busy || signs.length === 0} icon={<Check aria-hidden />}>
          {busy ? "Saving…" : "Save entry"}</Button>
        <Button variant="outline" onClick={() => { clearDraft(); onCancel(); }}>Cancel</Button>
      </div>
    </section>
  );
}

function describe(e: Entry): string {
  const skin = [e.redness ? `redness${e.redness_cm != null ? ` ${e.redness_cm} cm` : ""}` : "",
    e.warmth ? "warmth" : "", e.swelling ? "swelling" : "", e.maceration ? "soggy skin" : ""].filter(Boolean).join(", ");
  return [
    e.length_cm != null && e.width_cm != null ? `${e.length_cm} × ${e.width_cm} cm (${e.area_cm2} cm²)` : "",
    e.depth_cm != null ? `depth ${e.depth_cm} cm` : "",
    e.tissue ? `bed: ${e.tissue}` : "",
    e.drainage_amount ? `drainage: ${[e.drainage_amount, e.drainage_colour?.replace("_", "-"), e.odour ? "odour" : ""].filter(Boolean).join(", ")}` : "",
    skin ? `skin: ${skin}` : "",
    e.pain != null ? `pain ${e.pain}/10` : "", e.temp_c != null ? `${e.temp_c} °C` : "",
    e.glucose_mmol != null ? `glucose ${e.glucose_mmol} mmol/L` : "",
    e.offloading_worn != null ? `offloading worn: ${e.offloading_worn ? "yes" : "no"}` : "",
    e.dressing ? `dressing: ${e.dressing}` : "",
  ].filter(Boolean).join(" · ");
}

const photoUrl = (id: number) => `/api/wounds/photos/${id}`;

function EntryRow({ e, onOpenPhoto }: { e: Entry; onOpenPhoto: (p: { id: number; alt: string }) => void }) {
  return (
    <li className="glass rounded-card p-4 flex flex-col gap-2">
      <div className="text-base font-bold">
        {formatDateTime(e.recorded_at)}{e.source === "clinic" && " · clinic visit"}
      </div>
      <div className="text-base">{describe(e) || "No measurements recorded."}</div>
      {e.flags.level !== "none" && (
        <div className="text-base font-bold"><TriangleAlert className="mr-1 inline h-5 w-5 align-[-0.15em]" aria-hidden />Signs ticked: {e.flags.reasons.join("; ")}</div>
      )}
      {e.clinician_note && <div className="text-base">Clinician: {e.clinician_note}</div>}
      {e.note && <div className="text-base">Note: {e.note}</div>}
      {e.photos.length > 0 && (
        <div className="flex gap-2 flex-wrap">
          {e.photos.map(p => (
            <button key={p.id} type="button" className="rounded-square p-0"
                    onClick={() => onOpenPhoto({ id: p.id, alt: `${p.kind} photo, ${formatDate(e.recorded_at)}` })}
                    aria-label={`Open ${p.kind} photo from ${formatDate(e.recorded_at)}`}>
              <img src={photoUrl(p.id)} alt=""
                   className="w-32 h-32 object-cover rounded-square border-2" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

/** Latest two close-ups side by side, so a change is visible without the app judging it. */
function Compare({ entries }: { entries: Entry[] }) {
  const shots = entries.flatMap(e => e.photos.filter(p => p.kind === "closeup").slice(0, 1)
    .map(p => ({ id: p.id, date: formatDate(e.recorded_at) })));
  if (shots.length < 2) return null;
  const [latest, previous] = shots;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-big font-bold">Previous and latest close-up</h3>
      <div className="grid grid-cols-2 gap-3">
        {[previous, latest].map(s => (
          <figure key={s.id} className="m-0">
            <img src={photoUrl(s.id)} alt={`Close-up from ${s.date}`} className="w-full rounded-square border-2" />
            <figcaption className="text-base">{s.date}</figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

export function Wounds() {
  const { user } = useAuth();
  const isParent = user?.role === "parent";
  const canWrite = user?.role === "admin" || user?.role === "family";
  const { selected: picked, picker } = usePersonPicker();
  const person = isParent ? user?.person_id ?? null : picked;
  const [wounds, setWounds] = useState<Wound[]>([]);
  const [woundId, setWoundId] = useState<number | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [signs, setSigns] = useState<Sign[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [adding, setAdding] = useState(false);
  const [showEntry, setShowEntry] = useState(false);
  const [nw, setNw] = useState({ site: "", laterality: "right", first_noticed: "", cause: "", care_plan: "" });
  const [warning, setWarning] = useState<Flags | null>(null);
  const [ack, setAck] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refsFailed, setRefsFailed] = useState(false);
  const [photo, setPhoto] = useState<{ id: number; alt: string } | null>(null);

  const loadWounds = useCallback(async () => {
    if (person == null) { setLoading(false); return; }
    try {
      const res = await api.get<Wound[]>(`/api/people/${person}/wounds`);
      const list = Array.isArray(res) ? res : [];
      setWounds(list);
      setWoundId(id => (list.some(w => w.id === id) ? id : list[0]?.id ?? null));
    } catch { setWounds([]); setWoundId(null); setError("Could not load the wound list."); }
    finally { setLoading(false); }
  }, [person]);

  const loadDetail = useCallback(async () => {
    if (woundId == null) { setEntries([]); return; }
    try {
      const d = await api.get<{ entries: Entry[] }>(`/api/wounds/${woundId}`);
      setEntries(Array.isArray(d?.entries) ? d.entries : []);
    }
    catch { setEntries([]); setError("Could not load the entries."); }
  }, [woundId]);

  useEffect(() => { setWarning(null); void loadWounds(); }, [loadWounds]);
  useEffect(() => { void loadDetail(); }, [loadDetail]);
  const loadRefs = useCallback(() => {
    setRefsFailed(false);
    const fail = () => setRefsFailed(true);
    void api.get<Sign[]>("/api/wounds/signs")
      .then(r => { if (Array.isArray(r)) setSigns(r); else { setSigns([]); fail(); } })
      .catch(() => { setSigns([]); fail(); });
    void api.get<Contact[]>("/api/contacts")
      .then(r => { if (Array.isArray(r)) setContacts(r); else { setContacts([]); fail(); } })
      .catch(() => { setContacts([]); fail(); });
  }, []);
  useEffect(() => { loadRefs(); }, [loadRefs]);

  const wound = wounds.find(w => w.id === woundId) ?? null;
  const personContacts = contacts.filter(c => c.person_id == null || c.person_id === person);

  async function createWound() {
    if (person == null) return;
    if (nw.site.trim() === "") { setError("Say where the wound is."); return; }
    try {
      const w = await api.post<Wound>(`/api/people/${person}/wounds`, {
        site: nw.site, laterality: nw.laterality, first_noticed: nw.first_noticed || null,
        cause: nw.cause || null, care_plan: nw.care_plan || null,
      });
      setAdding(false); setError(null); setAck("Wound added");
      setNw({ site: "", laterality: "right", first_noticed: "", cause: "", care_plan: "" });
      await loadWounds(); setWoundId(w.id);
    } catch (x) { setError(`Could not add the wound: ${(x as Error).message}`); }
  }

  async function setStatus(status: "open" | "healed") {
    if (wound == null) return;
    try {
      await api.put(`/api/wounds/${wound.id}`, { site: wound.site, laterality: wound.laterality,
        first_noticed: wound.first_noticed, cause: wound.cause, care_plan: wound.care_plan, status });
      setAck(status === "healed" ? "Marked healed" : "Reopened"); await loadWounds();
    } catch (x) { setError(`Could not update the wound: ${(x as Error).message}`); }
  }

  return (
    <div className="p-6 flex flex-col gap-6">
      {ack != null && <Confirmation message={ack} onDone={() => setAck(null)} />}
      <h2 className="text-huge font-bold">Wound log</h2>
      <p className="text-base">A record for the wound-care team. The app never judges a wound or reads a photo.</p>
      {error != null && <p role="alert" className="text-base font-bold text-danger">{error}</p>}
      {!isParent && picker}
      {isParent && person == null && <p className="text-base">No profile is linked to this account yet.</p>}

      {refsFailed && <ErrorState onRetry={loadRefs} />}
      {warning != null && <WarningBox flags={warning} contacts={personContacts} onClose={() => setWarning(null)} />}

      <div className="flex gap-touch flex-wrap items-center">
        {wounds.map(w => (
          <button key={w.id} onClick={() => { setWoundId(w.id); setShowEntry(false); }}
                  className={`min-h-touch px-5 rounded-pill text-base font-bold ${w.id === woundId ? "btn-primary" : "chrome"}`}>
            {woundTitle(w)}{w.status === "healed" ? " (healed)" : ""}
          </button>
        ))}
        {canWrite && person != null && !adding && (
          <button onClick={() => setAdding(true)} className="min-h-touch px-4 rounded-pill chrome text-base font-bold inline-flex items-center gap-2"><Plus className="h-5 w-5" aria-hidden /> Add wound</button>
        )}
      </div>
      {loading && person != null && <ListSkeleton rows={2} />}
      {!loading && wounds.length === 0 && person != null && <p className="text-base">No wounds are being tracked.</p>}

      {adding && (
        <section className="glass rounded-card p-5 flex flex-col gap-4">
          <h3 className="text-big font-bold">New wound</h3>
          <label className={label}>Where is it?
            <input className={input} maxLength={200} value={nw.site} placeholder="e.g. sole of foot, under big toe"
                   onChange={e => setNw({ ...nw, site: e.target.value })} />
          </label>
          <div className="flex flex-wrap gap-4">
            <label className={label}>Side
              <select className={input} value={nw.laterality} onChange={e => setNw({ ...nw, laterality: e.target.value })}>
                <option value="right">Right</option><option value="left">Left</option><option value="na">Not applicable</option>
              </select>
            </label>
            <label className={label}>First noticed
              <input type="date" className={input} value={nw.first_noticed} onChange={e => setNw({ ...nw, first_noticed: e.target.value })} />
            </label>
          </div>
          <label className={label}>Cause, if known
            <input className={input} value={nw.cause} onChange={e => setNw({ ...nw, cause: e.target.value })} />
          </label>
          <label className={label}>Care plan from the care team (dressing, how often, offloading)
            <textarea className="field rounded-square p-3 text-base font-normal" rows={2} value={nw.care_plan}
                      onChange={e => setNw({ ...nw, care_plan: e.target.value })} />
          </label>
          <div className="flex gap-touch">
            <Button onClick={() => void createWound()}>Save wound</Button>
            <button onClick={() => setAdding(false)} className="min-h-touch px-4 rounded-pill chrome text-base font-bold">Cancel</button>
          </div>
        </section>
      )}

      {wound != null && (
        <>
          <section className="glass rounded-card p-5 flex flex-col gap-2">
            <h3 className="text-big font-bold">{woundTitle(wound)}</h3>
            {wound.first_noticed && <p className="text-base">First noticed: {formatDate(wound.first_noticed)}</p>}
            {wound.cause && <p className="text-base">Cause: {wound.cause}</p>}
            <p className="text-base whitespace-pre-wrap">Care plan: {wound.care_plan ?? "Not recorded"}</p>
            <div className="flex gap-touch flex-wrap">
              <a href={`/api/wounds/${wound.id}/export`} target="_blank" rel="noopener"
                 className="min-h-touch px-4 rounded-pill chrome text-base font-bold inline-flex items-center">Print / Save PDF for the clinic</a>
              {canWrite && (
                <button onClick={() => void setStatus(wound.status === "healed" ? "open" : "healed")}
                        className="min-h-touch px-4 rounded-pill chrome text-base font-bold">
                  {wound.status === "healed" ? "Reopen" : "Mark healed"}
                </button>
              )}
            </div>
          </section>

          {canWrite && !showEntry && (
            <div><Button onClick={() => setShowEntry(true)} icon={<Plus aria-hidden />}>Add entry</Button></div>
          )}
          {canWrite && showEntry && (
            <EntryForm wound={wound} signs={signs} onCancel={() => setShowEntry(false)} onSaved={(e, photoError) => {
              setShowEntry(false); setError(photoError); setAck("Entry saved");
              setWarning(e.flags.level === "none" ? null : e.flags);
              void loadDetail();
            }} />
          )}

          <WoundChart entries={entries} />
          <Compare entries={entries} />

          <section>
            <h3 className="text-big font-bold mb-2">Entries</h3>
            {entries.length === 0 && <p className="text-base">No entries yet.</p>}
            <ul className="flex flex-col gap-2">{entries.map(e => <EntryRow key={e.id} e={e} onOpenPhoto={setPhoto} />)}</ul>
          </section>
        </>
      )}

      {/* In-app lightbox: a new browser tab strands a parent on a bare image. */}
      <Dialog open={photo != null} onOpenChange={(o) => !o && setPhoto(null)}>
        <DialogContent className="max-w-3xl" aria-describedby={undefined}>
          <DialogTitle>{photo?.alt}</DialogTitle>
          {photo && <img src={photoUrl(photo.id)} alt={photo.alt} className="max-h-[70dvh] w-full rounded-square object-contain" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
