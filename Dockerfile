# Dockyard in one image: the API and the pages it serves.
#   docker build --tag dockyard:0.1.0 .
# Base images are pinned by digest, packages by hash (package-lock.json and requirements.txt).

# Stage 1: build the pages. Only the finished files leave this stage: no Node.js, no packages.
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS pages
WORKDIR /web
# The list of packages first. Docker repeats a step only when its files have changed, so an
# ordinary code change does not download the packages again.
COPY web/.npmrc web/package.json web/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY web/index.html web/tsconfig.json web/vite.config.ts ./
COPY web/public public
COPY web/src src
RUN npx vite build

FROM python:3.12-slim@sha256:df5f432ededef71dda688441d1e57f631b2427541ac6cce5cf65da41745d3f76 AS base
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_NO_CACHE_DIR=1

# Stage 2: install the API's packages into a virtual environment.
FROM base AS packages
# Any package index works (for example a nearby mirror): pip refuses files whose hash differs.
ARG PIP_INDEX_URL=https://pypi.org/simple
COPY api/requirements.txt /tmp/requirements.txt
RUN python -m venv /venv \
 && /venv/bin/pip install --require-hashes --only-binary=:all: \
        --index-url "$PIP_INDEX_URL" -r /tmp/requirements.txt

# Stage 3: the image that runs. Only the finished parts, and a user without any rights.
FROM base
LABEL org.opencontainers.image.title="Dockyard" \
      org.opencontainers.image.source="https://github.com/Musabnouman/dockyard" \
      org.opencontainers.image.licenses="Apache-2.0"
RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin dockyard
WORKDIR /app
COPY LICENSE NOTICE ./
COPY --from=packages /venv /venv
# The migrations are in the image too: whoever has the image can build the database it needs.
COPY api/alembic.ini ./
COPY api/migrations migrations
COPY api/src src
COPY --from=pages /web/dist web
ENV PATH="/venv/bin:$PATH" \
    PYTHONPATH=/app/src \
    DOCKYARD_WEB_DIR=/app/web
USER 10001
EXPOSE 8000
CMD ["uvicorn", "dockyard_api.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", "--no-server-header"]
