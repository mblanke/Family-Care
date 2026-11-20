"""Warning signs a caregiver can tick on a wound entry, and the fixed wording shown for them.

CLINICAL BOUNDARY: this is the one place the app shows "call someone" wording, and it is a
deliberate, documented exception (docs/superpowers/plans/2026-06-22-family-hub-overview.md).
It reacts only to signs a person ticked. It never reads measurements, photos or trends, and
never scores or grades a wound. The lists are a general checklist drawn from diabetic-foot
infection guidance (IWGDF/IDSA) and common wound-care teaching; the wording does not claim a
source for each item, and the care team's own instructions always take precedence.
"""

EMERGENCY_SIGNS: dict[str, str] = {
    "fever_chills": "Fever over 38 °C, or chills",
    "confusion": "New confusion or unusual drowsiness",
    "black_tissue": "New black or dark tissue",
    "red_streaks": "Red streaks or fast-spreading redness",
}

SAME_DAY_SIGNS: dict[str, str] = {
    "redness_over_2cm": "Redness more than 2 cm from the wound edge",
    "new_pus_or_odour": "New pus or odour",
    "more_drainage": "More drainage than before",
    "new_swelling_warmth": "New swelling or warmth",
    "bone_or_tendon": "Bone or tendon visible",
    "wound_larger": "Wound noticeably larger",
}

SIGN_KEYS: frozenset[str] = frozenset(EMERGENCY_SIGNS) | frozenset(SAME_DAY_SIGNS)

EMERGENCY_MESSAGE = (
    "These are signs to get emergency care for now. Call 911 or go to the emergency department:"
)
SAME_DAY_MESSAGE = "These are signs to report to the wound-care team today:"


def catalogue() -> list[dict]:
    """Every sign with its label and level, emergency first (drives the tick-list on clients)."""
    return (
        [{"key": k, "label": v, "level": "emergency"} for k, v in EMERGENCY_SIGNS.items()]
        + [{"key": k, "label": v, "level": "same_day"} for k, v in SAME_DAY_SIGNS.items()]
    )


def label_for(key: str) -> str:
    return EMERGENCY_SIGNS.get(key) or SAME_DAY_SIGNS.get(key) or key


def flags_for(signs: list[str] | None) -> dict:
    """Fixed wording for the ticked signs. The highest level wins; unknown keys are ignored."""
    ticked = set(signs or [])
    emergency = [label for key, label in EMERGENCY_SIGNS.items() if key in ticked]
    same_day = [label for key, label in SAME_DAY_SIGNS.items() if key in ticked]
    if emergency:
        return {"level": "emergency", "message": EMERGENCY_MESSAGE, "reasons": emergency + same_day}
    if same_day:
        return {"level": "same_day", "message": SAME_DAY_MESSAGE, "reasons": same_day}
    return {"level": "none", "message": None, "reasons": []}
