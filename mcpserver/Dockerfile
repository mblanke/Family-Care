FROM python:3.13-slim
WORKDIR /app
# Exact, hash-checked versions (see the file's header to upgrade); the app runs from /app, not as a package.
COPY backend/requirements.lock ./
RUN pip install --no-cache-dir --require-hashes -r requirements.lock
COPY backend/ ./
COPY mcpserver/ ./mcpserver/
EXPOSE 8765
# Package is named `mcpserver` (NOT `mcp`) to avoid shadowing the `mcp` SDK that FastMCP imports.
CMD ["python", "-m", "mcpserver.server"]
