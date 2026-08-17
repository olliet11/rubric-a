# ---- Stage 1: frontend build
FROM node:22-alpine AS frontend
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install
COPY frontend/ ./
RUN npm run build

# ---- Stage 2: python runtime (CPU-only inference)
FROM python:3.12-slim
WORKDIR /srv

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg libgl1 libglib2.0-0 curl \
    && rm -rf /var/lib/apt/lists/*

# CPU torch wheels first so ultralytics doesn't pull CUDA builds (~2GB saved)
RUN pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu

COPY backend/pyproject.toml backend/pyproject.toml
COPY backend/app backend/app
COPY backend/seed backend/seed
RUN pip install --no-cache-dir ./backend

# Bake model weights into the image so first run on a fresh host is instant.
# The YuNet face model lands in backend/app/../models (outside the /data volume, so a
# fresh volume doesn't trigger a re-download).
# `spacy download` resolves the model through the GitHub API, which rate-limits (429)
# and fails the build from a cold host. Install the wheel by URL instead — same
# artefact, pinned, no lookup.
ARG SPACY_MODEL_URL=https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl
RUN pip install --no-cache-dir "$SPACY_MODEL_URL" \
    && cd /srv && python -c "from ultralytics import YOLO, SAM; YOLO('yolo11n.pt'); SAM('mobile_sam.pt')" \
    && python -c "from faster_whisper import WhisperModel; WhisperModel('base', device='cpu', compute_type='int8')"

# From /srv/backend so the cache lands in the same models/ dir the server resolves at runtime.
# Pre-baking the face model is an optimisation, not a requirement: GitHub rate-limits
# datacentre IPs (404/429) and the runtime already reports the model as unavailable and
# skips face labels rather than failing. Never let it break the image build.
RUN cd /srv/backend && python -c "from app.ai.face_detect import detector; detector.load()" \
    || echo "face model not pre-baked; will be fetched on first use"

COPY --from=frontend /app/dist frontend/dist

ENV RUBRIC_DATA_DIR=/data
VOLUME /data
EXPOSE 8000

WORKDIR /srv/backend
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s \
    CMD curl -sf http://localhost:8000/health || exit 1

# Seed on first boot (empty data dir), then serve. Single worker: models load once.
CMD ["sh", "-c", "test -f /data/rubric.db || python -m seed.seed; uvicorn app.main:app --host 0.0.0.0 --port 8000"]
