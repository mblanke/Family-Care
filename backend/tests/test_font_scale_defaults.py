from app.models.user import default_font_scale
from app.services import auth


def test_default_size_follows_role():
    assert default_font_scale("admin") == "compact"
    assert default_font_scale("family") == "compact"
    assert default_font_scale("parent") == "normal"


def test_new_accounts_get_the_role_default(db):
    admin = auth.create_user(db, username="a", password="pw", display_name="A", role="admin")
    kid = auth.create_user(db, username="k", password="pw", display_name="K", role="family")
    mom = auth.create_user(db, username="m", password="pw", display_name="M", role="parent")
    assert (admin.font_scale, kid.font_scale, mom.font_scale) == ("compact", "compact", "normal")
