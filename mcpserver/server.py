"""FastMCP server entry-point for family-hub.

Auth (fastmcp 3.4.2):
  Bearer-token protection is wired via the `auth` kwarg on FastMCP(), which
  accepts an AuthProvider object (a TokenVerifier subclass from
  fastmcp.server.auth).  The run() call does NOT accept an `auth` argument —
  auth must be set at construction time.

  The server always serves HTTP, so it refuses to start unless MCP_TOKEN is a
  real secret (32+ characters, not a shipped placeholder).
"""

import os
import secrets

from fastmcp import FastMCP
from fastmcp.server.auth import AccessToken, TokenVerifier


class StaticTokenVerifier(TokenVerifier):
    """Verifies that the incoming Bearer token matches a fixed secret."""

    def __init__(self, token: str) -> None:
        super().__init__()
        self._token = token

    async def verify_token(self, token: str) -> AccessToken | None:
        if token and self._token and secrets.compare_digest(token, self._token):
            return AccessToken(token=token, client_id="familyhub-admin", scopes=[])
        return None


_TOKEN = os.environ.get("MCP_TOKEN", "")
_PLACEHOLDERS = {"change-me-mcp-token", "dev-mcp-token"}


def require_token(token: str) -> None:
    if len(token) < 32 or token in _PLACEHOLDERS:
        raise RuntimeError("MCP_TOKEN must be set to a random secret of 32+ characters "
                           "(e.g. `openssl rand -hex 32`); refusing to serve admin tools without it.")


mcp = FastMCP(
    name="family-hub",
    auth=StaticTokenVerifier(_TOKEN) if _TOKEN else None,
)

# Tool modules register their tools against `mcp` on import (filled in Tasks 2-4).
from mcpserver import tools_read, tools_write, tools_destructive  # noqa: F401,E402

if __name__ == "__main__":
    require_token(_TOKEN)
    mcp.run(transport="http", host="0.0.0.0", port=8765)
