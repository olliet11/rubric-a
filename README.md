# Rubric A — multimodal annotation platform POC

A working proof-of-concept of a data-annotation platform: images, text, video, and
audio; manual annotation plus **real** AI suggestions (local models + any LLM via
LiteLLM); consensus QA with inter-annotator agreement; training-ready exports
(COCO / YOLO / JSONL / JSON).

- **Backend**: FastAPI + SQLAlchemy + SQLite · YOLO11n, MobileSAM, ByteTrack,
  YuNet (faces), faster-whisper, spaCy (all local/CPU) · LiteLLM for provider-agnostic
  LLM assists · async jobs with polling · unified Label-Studio-style `result` schema
- **Frontend**: React 18 + TypeScript + Vite · react-konva canvases ·
  wavesurfer.js v7 (server-computed peaks) · Tailwind

## Quickstart (local dev)

Prereqs: Python 3.12 (or `uv`), Node 20+, ffmpeg (`brew install ffmpeg`).

```bash
make setup      # backend venv + deps, spaCy model, frontend npm install
make seed       # create + seed the demo database (runs real YOLO/tracking inference)
make backend    # terminal 1 → http://localhost:8000
make frontend   # terminal 2 → http://localhost:5173
```

Wait for the sidebar dot to say **models ready** (first run downloads ~200 MB of
weights), then open http://localhost:5173.

Optional LLM suggestions: copy `.env.example` → `backend/.env`, set
`RUBRIC_LITELLM_MODEL` (any LiteLLM provider string) plus the provider's API key.

## Docker

```bash
docker compose up --build       # app + Caddy on http://localhost
```

AWS deployment: see [`deploy/AWS.md`](deploy/AWS.md).

## The demo script (Beats 0–5)

0. **Connect a source** — Data → Amazon S3 tile → Connect. Files stream in with
   live counts by type. *Import to projects* fills the empty hero project.
   (The S3 wire is simulated on seeded data; everything downstream is real.)
   You can also add data directly: every project page has **+ Add tasks**
   (drag-and-drop upload — images/video/audio files, or .txt/pasted paragraphs
   for text projects) and **⚙ Ontology** (add/rename/recolor/delete labels;
   renames cascade into existing annotations).
1. **Command center** — dashboard: throughput, quality, segmented progress bars.
2. **The problem** — open *CCTV Frame Audit*: 0 % annotated, raw thumbnail grid.
3. **The hero** — open a task, draw one box by hand; hit **✦ AI assist** (real
   YOLO, ~20 ms) and confirm the dashed suggestions. Then back on the project:
   **✦ Auto-annotate** → pick model + confidence threshold → run. The grid
   populates live; low-confidence tasks get flagged **needs review**; the progress
   bar jumps. Bonus wow: the **SAM click-to-segment** tool.
4. **Breadth** — *Support Ticket NER*: AI assist highlights entity spans (spaCy,
   or your LLM if configured). *Traffic Camera Tracking*: open the tracked clip,
   scrub the FPS timeline — keyframe diamonds, interpolated boxes. *Call Center
   Transcription*: AI assist runs whisper; accept the transcript regions.
5. **Payoff** — *Everyday Objects QA* → Review tab: two annotators overlaid
   (solid vs dashed), agreement badges, resolve a disagreement via
   **Merge as consensus** — watch Quality tick up. Export tab: download COCO /
   YOLO — "dataset ready for training".

**Reset between rehearsals** (Beats 0 and 3 mutate state):

```bash
make reset-demo          # local
docker compose exec app python -m seed.seed   # docker
```

## Tests

```bash
make test    # QA math (IoU-F1, span-F1), API lifecycle, export round-trips (pycocotools)
```

## Repo layout

```
backend/app        FastAPI app: models, routers, qa.py, stats.py, jobs.py
backend/app/ai     SuggestionProvider registry: yolo, sam, track, faces, whisper, spacy,
                   litellm · ontology_bridge maps ontology labels onto detector classes
backend/app/export COCO / YOLO / JSONL / native converters
backend/seed       demo assets + idempotent seed script
frontend/src       React SPA: dashboard, connect-source, project, editors, review
deploy/            Caddyfile, EC2 user-data, AWS deployment guide
```
