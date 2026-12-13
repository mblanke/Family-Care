"""Wound photos on local disk (the `woundphotos` volume). Never sent to any model or third party."""
import os
import uuid

MAX_BYTES = 15 * 1024 * 1024
MAX_PHOTOS_PER_ENTRY = 6
MAX_TOTAL_BYTES = 20 * 1024**3   # keep a runaway uploader from filling the shared volume

_MEDIA_TYPES = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp"}


class PhotoRejected(ValueError):
    """The upload is not an image this app stores."""


class StorageFull(Exception):
    pass


def photo_dir() -> str:
    # Read at call time so tests (and a changed env) take effect without re-importing.
    return os.environ.get("WOUND_PHOTO_DIR", "/data/wound-photos")


def sniff(image_bytes: bytes) -> str | None:
    """File extension from magic bytes, or None. Strict: unknown bytes are never assumed JPEG."""
    if image_bytes[:3] == b"\xff\xd8\xff":
        return "jpg"
    if image_bytes[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if image_bytes[:4] == b"RIFF" and image_bytes[8:12] == b"WEBP":
        return "webp"
    return None


def save(image_bytes: bytes) -> str:
    """Validate and store a photo; returns the file name to record."""
    if not image_bytes:
        raise PhotoRejected("The photo is empty.")
    if len(image_bytes) > MAX_BYTES:
        raise PhotoRejected("The photo is larger than 15 MB.")
    ext = sniff(image_bytes)
    if ext is None:
        raise PhotoRejected("Only JPEG, PNG or WEBP photos can be stored.")
    os.makedirs(photo_dir(), exist_ok=True)
    used = sum(e.stat().st_size for e in os.scandir(photo_dir()) if e.is_file())
    if used + len(image_bytes) > MAX_TOTAL_BYTES:
        raise StorageFull("Wound photo storage is full. Ask the admin to free space.")
    name = f"{uuid.uuid4().hex}.{ext}"
    with open(os.path.join(photo_dir(), name), "wb") as f:
        f.write(image_bytes)
    return name


def resolve(name: str) -> tuple[str, str] | None:
    """(absolute path, media type) for a stored photo, or None if it is missing or not ours."""
    stem, _, ext = name.rpartition(".")
    if os.path.basename(name) != name or not stem or ext not in _MEDIA_TYPES:
        return None
    path = os.path.join(photo_dir(), name)
    if not os.path.isfile(path):
        return None
    return path, _MEDIA_TYPES[ext]
