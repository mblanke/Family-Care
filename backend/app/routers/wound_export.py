from html import escape
from fastapi import APIRouter, Depends
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session
from app.db import get_db
from app.models.wound import Wound, WoundEntry
from app.routers.wounds import wound_for
from app.services import people, wound_signs, wounds as svc

router = APIRouter(prefix="/api", tags=["wound-export"])

_SIDE = {"left": "Left", "right": "Right", "na": ""}


def _yn(value: bool | None) -> str:
    return "" if value is None else ("yes" if value else "no")


def _num(value: float | int | None, unit: str = "") -> str:
    return "" if value is None else f"{value:g}{unit}"


def _skin(e: WoundEntry) -> str:
    parts = []
    if e.redness:
        parts.append("redness" + (f" {e.redness_cm:g} cm" if e.redness_cm is not None else ""))
    parts += [name for name, on in (("warmth", e.warmth), ("swelling", e.swelling),
                                    ("maceration", e.maceration)) if on]
    return ", ".join(parts)


def _drainage(e: WoundEntry) -> str:
    parts = [e.drainage_amount or "", (e.drainage_colour or "").replace("_", "-")]
    if e.odour:
        parts.append("odour")
    return ", ".join(p for p in parts if p)


def _size(e: WoundEntry) -> str:
    if e.length_cm is None and e.width_cm is None:
        return ""
    return f"{_num(e.length_cm) or '?'} × {_num(e.width_cm) or '?'}"


def _trend_svg(entries: list[WoundEntry]) -> str:
    """Area over time as a plain line (oldest left). No bands, no colour coding."""
    points = [(e.recorded_at, svc.area_cm2(e)) for e in entries if svc.area_cm2(e) is not None]
    if len(points) < 2:
        return ""
    top = max(a for _, a in points) or 1
    t0, t1 = points[0][0].timestamp(), points[-1][0].timestamp()
    span = (t1 - t0) or 1
    coords = " ".join(
        f"{20 + 560 * (t.timestamp() - t0) / span:.1f},{110 - 90 * a / top:.1f}" for t, a in points
    )
    return (
        '<h2>Area over time (length × width, cm²)</h2>'
        '<svg viewBox="0 0 600 130" width="100%" role="img" aria-label="Wound area over time">'
        '<line x1="20" y1="110" x2="580" y2="110" stroke="#999"/>'
        f'<polyline fill="none" stroke="#111" stroke-width="2" points="{coords}"/>'
        f'<text x="20" y="14" font-size="12">max {top:g} cm²</text>'
        f'<text x="20" y="126" font-size="12">{points[0][0]:%Y-%m-%d}</text>'
        f'<text x="580" y="126" font-size="12" text-anchor="end">{points[-1][0]:%Y-%m-%d}</text>'
        '</svg>'
    )


@router.get("/wounds/{wid}/export", response_class=HTMLResponse)
def export(wound: Wound = Depends(wound_for), db: Session = Depends(get_db)):
    person = people.get_person(db, wound.person_id)
    entries = list(reversed(wound.entries))  # oldest first for a clinician reading down the page
    name = escape(person.name if person else "")
    title = escape(" ".join(p for p in (_SIDE.get(wound.laterality, ""), wound.site) if p))
    dob = (f"<p>Date of birth: {person.date_of_birth:%Y-%m-%d}</p>"
           if person and person.date_of_birth else "")
    facts = "".join(
        f"<p><b>{label}:</b> {escape(str(value))}</p>" for label, value in (
            ("First noticed", wound.first_noticed), ("Cause", wound.cause),
            ("Care plan", wound.care_plan),
            ("Status", "healed" if wound.status == "healed" else "open"),
        ) if value
    )
    rows = "".join(
        f"<tr><td>{e.recorded_at:%Y-%m-%d %H:%M}{' (clinic)' if e.source == 'clinic' else ''}</td>"
        f"<td>{_size(e)}</td><td>{_num(svc.area_cm2(e))}</td>"
        f"<td>{_num(e.depth_cm)}</td><td>{escape(e.tissue or '')}</td><td>{escape(_drainage(e))}</td>"
        f"<td>{escape(_skin(e))}</td><td>{_num(e.pain)}</td><td>{_num(e.temp_c)}</td>"
        f"<td>{_num(e.glucose_mmol)}</td><td>{_yn(e.offloading_worn)}</td>"
        f"<td>{escape('; '.join(wound_signs.label_for(s) for s in (e.signs or [])))}</td>"
        f"<td>{escape(' — '.join(t for t in (e.dressing, e.clinician_note, e.note) if t))}</td></tr>"
        for e in entries
    )
    photos = "".join(
        f'<figure><img src="/api/wounds/photos/{p.id}" alt="Wound photo {e.recorded_at:%Y-%m-%d}">'
        f"<figcaption>{e.recorded_at:%Y-%m-%d} · {escape(p.kind)}</figcaption></figure>"
        for e in entries for p in e.photos
    )
    return f"""<!doctype html><html><head><meta charset="utf-8">
<title>Wound record — {name} — {title}</title>
<style>body{{font-family:system-ui;font-size:14px;padding:24px}}
table{{border-collapse:collapse;width:100%}}td,th{{border:1px solid #999;padding:4px;text-align:left;vertical-align:top}}
h2{{font-size:16px;margin-top:20px}}.photos{{display:flex;flex-wrap:wrap;gap:8px}}
figure{{margin:0;width:31%;break-inside:avoid}}img{{width:100%}}figcaption{{font-size:12px}}</style>
</head><body>
<h1>Wound record — {name}</h1>
{dob}
<p><b>Wound:</b> {title}</p>
{facts}
<p>{len(entries)} entries · generated for sharing with a clinician.</p>
<table><thead><tr><th>When</th><th>L × W (cm)</th><th>Area (cm²)</th><th>Depth (cm)</th><th>Wound bed</th>
<th>Drainage</th><th>Surrounding skin</th><th>Pain 0–10</th><th>Temp °C</th><th>Glucose mmol/L</th>
<th>Offloading worn</th><th>Warning signs ticked</th><th>Dressing / notes</th></tr></thead><tbody>{rows}</tbody></table>
{_trend_svg(entries)}
{'<h2>Photos</h2><div class="photos">' + photos + '</div>' if photos else ''}
<p style="margin-top:16px;font-style:italic">A personal record kept by family — not a clinical assessment and not medical advice.</p>
</body></html>"""
