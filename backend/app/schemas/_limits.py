"""Length caps for free text in request bodies (stored and re-served to the whole family)."""
from typing import Annotated
from pydantic import Field

Short = Annotated[str, Field(max_length=200)]    # names, titles, phone numbers
Long = Annotated[str, Field(max_length=4000)]    # notes and other free text
