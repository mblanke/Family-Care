"""Unit tests for StaticTokenVerifier bearer-auth."""

import pytest
from mcpserver.server import StaticTokenVerifier


@pytest.mark.asyncio
async def test_correct_token_returns_access_token():
    verifier = StaticTokenVerifier("secret")
    result = await verifier.verify_token("secret")
    assert result is not None
    assert result.client_id == "familyhub-admin"


@pytest.mark.asyncio
async def test_wrong_token_returns_none():
    verifier = StaticTokenVerifier("secret")
    result = await verifier.verify_token("wrong")
    assert result is None


@pytest.mark.asyncio
async def test_empty_token_returns_none():
    verifier = StaticTokenVerifier("secret")
    result = await verifier.verify_token("")
    assert result is None


@pytest.mark.parametrize("token", ["", "short", "change-me-mcp-token"])
def test_require_token_refuses_weak(token):
    from mcpserver.server import require_token
    with pytest.raises(RuntimeError):
        require_token(token)


def test_require_token_accepts_random():
    from mcpserver.server import require_token
    require_token("a" * 64)
