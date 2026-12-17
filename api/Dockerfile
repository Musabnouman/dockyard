# Dockyard API image.
# The base image is pinned by digest; every dependency is pinned by hash in requirements.txt.

FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016 AS base
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_NO_CACHE_DIR=1

# Stage 1: install the dependencies into a virtual environment.
FROM base AS deps
# Any package index works (for example a nearby mirror): pip refuses files whose hash differs.
ARG PIP_INDEX_URL=https://pypi.org/simple
COPY requirements.txt /tmp/requirements.txt
RUN python -m venv /venv \
 && /venv/bin/pip install --require-hashes --only-binary=:all: \
        --index-url "$PIP_INDEX_URL" -r /tmp/requirements.txt

# Stage 2: the image that runs. Only the finished environment and our code, as a non-root user.
FROM base AS runtime
RUN useradd --uid 10001 --no-create-home --shell /usr/sbin/nologin dockyard
COPY --from=deps /venv /venv
# Migrations ship in the image, so the cluster can run "alembic upgrade head" with the same build.
COPY alembic.ini /app/alembic.ini
COPY migrations /app/migrations
COPY src /app/src
ENV PATH="/venv/bin:$PATH" \
    PYTHONPATH=/app/src
WORKDIR /app
USER 10001
EXPOSE 8000
CMD ["uvicorn", "dockyard_api.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000"]
