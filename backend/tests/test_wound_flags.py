from app.services import wound_signs as ws


def test_no_signs_means_no_wording():
    assert ws.flags_for([]) == {"level": "none", "message": None, "reasons": []}
    assert ws.flags_for(None)["level"] == "none"


def test_same_day_signs_use_the_call_wording():
    f = ws.flags_for(["redness_over_2cm", "new_pus_or_odour"])
    assert f["level"] == "same_day" and f["message"] == ws.SAME_DAY_MESSAGE
    assert f["reasons"] == ["Redness more than 2 cm from the wound edge", "New pus or odour"]


def test_any_emergency_sign_wins_and_lists_everything_ticked():
    f = ws.flags_for(["wound_larger", "fever_chills"])
    assert f["level"] == "emergency" and f["message"] == ws.EMERGENCY_MESSAGE
    assert f["reasons"] == ["Fever over 38 °C, or chills", "Wound noticeably larger"]


def test_unknown_keys_are_ignored():
    assert ws.flags_for(["made_up"])["level"] == "none"


def test_catalogue_lists_every_sign_once_emergency_first():
    cat = ws.catalogue()
    assert {c["key"] for c in cat} == ws.SIGN_KEYS and len(cat) == len(ws.SIGN_KEYS)
    levels = [c["level"] for c in cat]
    assert levels == sorted(levels, key=lambda lv: lv != "emergency")
