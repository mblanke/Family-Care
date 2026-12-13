"""Reject request bodies over a cap before anything parses or spools them to disk."""
from starlette.responses import PlainTextResponse

MAX_BODY_BYTES = 20 * 1024 * 1024   # largest single upload (wound photo, 15 MB) plus multipart overhead


class _TooLarge(Exception):
    pass


class BodyLimit:
    def __init__(self, app, max_bytes: int = MAX_BODY_BYTES):
        self.app, self.max_bytes = app, max_bytes

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        length = dict(scope["headers"]).get(b"content-length")
        if length is not None and (not length.isdigit() or int(length) > self.max_bytes):
            return await PlainTextResponse("Request body too large", 413)(scope, receive, send)
        seen = 0
        started = False

        async def counted_receive():
            nonlocal seen
            msg = await receive()
            if msg["type"] == "http.request":
                seen += len(msg.get("body", b""))
                if seen > self.max_bytes:   # chunked upload with no Content-Length
                    # FastAPI's body parser may turn this into a 400 first; still stopped, just not a 413.
                    raise _TooLarge
            return msg

        async def tracked_send(msg):
            nonlocal started
            started = started or msg["type"] == "http.response.start"
            await send(msg)

        try:
            await self.app(scope, counted_receive, tracked_send)
        except _TooLarge:
            if not started:
                await PlainTextResponse("Request body too large", 413)(scope, receive, send)
