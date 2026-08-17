# Rubric A — Session Handoff

> **What this is:** a complete state-of-the-world doc for the Rubric A POC — what exists, how it works,
> how to run it locally, and how to update the live AWS deployment. Written 2026-08-14 after the initial
> build + deploy sessions. Read this first when picking the project back up.

---

## 1. What this project is

**Rubric A** is a working POC of a multimodal data-annotation platform (an Encord-style product demo),
built from the brief in `poc.md`. It is a **real system, not a mockup**: functional FastAPI backend,
React SPA, genuine local AI inference, consensus QA math, and training-ready exports. The only
simulated thing in the entire app is the S3 *wire connection* in the connect-source flow (it streams
seeded files); everything downstream of it is real.

**Live deployment:** http://3.89.141.176 (AWS account `878994320278`, profile `research`, us-east-1).

### The demo script it was built around (Beats 0–5)

| Beat | What you show | Where |
|---|---|---|
| 0 | "Connect data source" — S3 tile, pre-seeded credentials, files stream in with live type counts, *Import to projects* fills the empty hero project | Sidebar → **Data** |
| 1 | Command center — KPI tiles, 14-day throughput chart, segmented progress bars, quality scores | **Home** |
| 2 | The problem — hero project at 0%, raw unlabeled thumbnail grid | *CCTV Frame Audit* |
| 3 | **The hero** — draw one box by hand → **✦ AI assist** (real YOLO, ~20 ms) → confirm dashed suggestions. Then project-level **✦ Auto-annotate**: pick model + confidence threshold, batch job populates the grid live, low-confidence tasks flagged amber, progress bar jumps. Bonus: **SAM click-to-segment** | *CCTV Frame Audit* |
| 4 | Breadth — text NER spans (spaCy), video tracking on an FPS timeline with keyframe interpolation, whisper audio transcription | *Support Ticket NER*, *Traffic Camera Tracking*, *Call Center Transcription* |
| 5 | Payoff — consensus QA: two annotators overlaid (solid vs dashed), IoU-F1 agreement badges, **Merge as consensus** → quality ticks up → Export COCO/YOLO ("dataset ready for training") | *Everyday Objects QA* → Review / Export tabs |

Full presenter script with talk-track hints: `README.md` § "The demo script".

**⚠ Beats 0 and 3 mutate state.** Reset between rehearsals:
`make reset-demo` locally · `sudo docker compose exec app python -m seed.seed` on the server.

### Features beyond the beats

- **+ New project** (dashboard header, and the empty state when no projects exist): name, description,
  modality picker, starter ontology (prefilled per modality with labels the bundled models can actually
  suggest, editable inline) and annotator guidelines. `control_type` follows the modality, so the right
  editor loads. Lands on the new project's page, where **+ Add tasks** fills it.
- **⚙ Ontology editor** (project page + annotation editor sidebar): add / rename / recolor / re-hotkey /
  delete labels for any project. Renames **cascade** into every stored annotation & prediction and keep
  the YOLO class-mapping intact; deletes strip affected items after an explicit warning with usage counts.
- **+ Add tasks** (project page): drag-and-drop upload of new items — images/video/audio files
  (probed for real metadata: dimensions, fps/frame count, duration; 200 MB/file cap; per-file error
  reporting; corrupt files rejected) and, for text projects, .txt upload or paste-a-paragraph.
- **LLM suggestions via LiteLLM** (provider-agnostic): set `RUBRIC_LITELLM_MODEL` (any LiteLLM model
  string) + the provider API key in the env; an "LLM" option then appears in AI-assist / Auto-annotate.
  Without the env var the option is hidden. LLM span offsets are never trusted — the backend re-locates
  quoted strings in the source text.
- **Demo checklist** (sidebar → **Demo checklist**): the client's own capability list, 53 items across 10
  categories, as a tick list for walking through what the platform covers. Ticks are per-browser
  (`localStorage`, key `rubric-a:demo-checklist`) — a presenter's scratch pad, deliberately not project
  data, so it needs no API and survives a reseed. Edit the list in `frontend/src/checklist.ts`.
- **Review flows**: single-annotator approve/reject *and* dual-annotator consensus (accept A / accept B /
  merge union) with agreement scores (label-gated greedy IoU matching → detection F1 for boxes;
  char-overlap micro-F1 for spans; temporal-overlap F1 for audio segments).
- **Exports**: COCO JSON (pycocotools-valid), YOLO zip (labels + dataset.yaml), JSONL, native JSON.
  Selection precedence per task: ground-truth/consensus > approved > (`include=all`) submitted.

---

## 2. Architecture

```
┌────────────────────────────── one container (or two dev servers) ─────────────────────────────┐
│  React 18 + TS + Vite SPA          FastAPI (single uvicorn worker)                            │
│  react-konva canvases     ──────►  routers: projects tasks annotations predict jobs review    │
│  wavesurfer v7 (server peaks)               export users data_sources uploads                 │
│  react-query polling               SQLAlchemy → SQLite (WAL) at $RUBRIC_DATA_DIR/rubric.db    │
│  zustand (editor state)            media files at $RUBRIC_DATA_DIR/media (HTTP Range)         │
│                                    ThreadPoolExecutor(2) job runner + jobs table (poll model) │
│                                    AI registry: (modality, name) → SuggestionProvider         │
└───────────────────────────────────────────────────────────────────────────────────────────────┘
```

### UI conventions (light theme)

The product chrome is light: `page` behind, white `surface` cards, `edge` borders, green
`accent` for actions with the `accentsoft`/`accentink` pair for tinted states. Tokens live in
`tailwind.config.js` — use the names, never raw hex, so a retheme stays a one-file change.
Numbers, object keys, ids and durations take the `.tnum` class (mono + tabular figures) so
columns of figures line up and keys read as data. Icons are inline SVGs in `components/icons.tsx`
rather than a dependency; there are no emoji in the UI. The annotation editor is the one dark
surface — media and overlays need it — via the `canvas`/`canvasraised`/`canvasedge` tokens, with
light chrome around it.

Top-level nav is Home · Data · Annotate · Review · Team · Export · Demo checklist. Annotate,
Review and Export are cross-project entry points built on the existing per-project endpoints;
the project page keeps its own Review and Export tabs, which they link into.

### Key design decisions (don't accidentally undo these)

1. **Unified result schema** (Label-Studio style). Annotations and predictions store the same
   `result: [{id, type, from_name, to_name, score?, value}]` JSON. Geometry is **percent coords**
   (+ `original_width/height` in task meta); text spans are char offsets; audio segments are seconds;
   video tracks are keyframe `sequences` with `enabled:false` = track leaves frame, interpolated
   **client-side** (`frontend/src/components/editor/interpolate.ts`).
2. **Suggestions vs annotations** (Argilla semantics): predictions render as dashed "ghosts" the human
   accepts/rejects; accepted ones are submitted with `origin: prediction-modified` + `parent_prediction_id`.
3. **Async jobs by polling, no websockets.** Anything slow (tracking, whisper, batch auto-annotate,
   source-sync) returns `202 {job_id}`; the SPA polls `GET /api/jobs/{id}`. This also makes the app
   immune to LB/proxy timeouts.
4. **Batch auto-annotate threshold rule**: items with score ≥ threshold become a **draft annotation**
   (pre-annotation); items below stay prediction-only (surface as suggestions in the editor). A task is
   **flagged** when the model found nothing or >⅓ of its detections are below threshold. Submitting a
   task clears its `auto_label` badge.
5. **Quality metric** (`backend/app/qa.py::task_quality`): per task — 1.0 if consensus/approved exists;
   the inter-annotator agreement score if 2 submitted annotations are unresolved; 0 if all rejected;
   drafts excluded. Resolving a disagreement therefore visibly raises project quality (the Beat-5 moment).
6. **Models load once** at startup in a warmup thread; `/health` reports per-provider readiness and the
   UI gates AI buttons on it. Device auto-detect, CPU-safe (no MPS/CUDA assumptions).
7. **Ontology labels are mapped onto detector classes, never assumed equal**
   (`ai/ontology_bridge.py`). Resolution order: explicit `class_map` > exact/case-insensitive class name
   > synonym table (`pedestrian`→`person`, `van`→`truck`, …) > the YuNet face model for `face`/`head`
   labels, which COCO cannot produce at all. Whatever is left is reported as **unreachable** rather than
   silently dropped: every predict response carries `diagnostics.notes` (what the model saw, what didn't
   map, what no model covers) and the editor shows it next to the suggestion list — an empty result must
   never be indistinguishable from a broken model.
8. **SQLite is fine here**: WAL mode, busy_timeout, short-lived sessions in jobs, max 2 job workers,
   single uvicorn worker. Postgres swap = set `RUBRIC_DB_URL` (SQLAlchemy is dialect-agnostic).

### Repo map

```
poc.md                     original brief
README.md                  quickstart + demo script          HANDOFF.md   ← you are here
Makefile                   setup / seed / backend / frontend / test / reset-demo
Dockerfile                 node build stage → python:3.12-slim, CPU torch wheels, WEIGHTS BAKED IN
docker-compose.yml         app (:8000, ./data volume) + caddy (:80/:443)
.env.example               LITELLM + SITE_ADDRESS knobs
backend/
  app/
    main.py                app factory, lifespan warmup, SPA static mount + fallback
    config.py              pydantic-settings, env prefix RUBRIC_, data_dir/media_root
    db.py models.py        engine + ORM (users, projects, tasks, predictions, annotations,
                           jobs, data_sources, source_files)
    schemas.py             pydantic request/response shapes
    stats.py               project stats, dashboard stats, task-status recompute
    qa.py                  agreement math (IoU-F1 / span-F1 / segment-F1) + quality
    jobs.py                ThreadPoolExecutor runner + progress writes
    ontology.py            label usage counts, rename/delete cascades
    media_probe.py         image/video/audio metadata probes (shared seed + uploads)
    ai/                    base.py (protocol/registry/warmup) + yolo_detect, sam_click,
                           yolo_track, whisper_asr, spacy_ner, litellm_provider,
                           face_detect (YuNet + IoU tracker), ontology_bridge (label↔class)
    export/                coco.py yolo.py jsonl.py native.py select.py
    routers/               projects tasks annotations predict jobs review export users
                           data_sources uploads
  seed/                    seed.py (idempotent, REAL inference at seed time, fixed RNG),
                           ontologies.py, assets/ (~8 MB committed demo media)
  tests/                   37 tests: qa math, API lifecycle, consensus, ontology cascades,
                           label↔detector-class bridge + face track association,
                           uploads, export round-trips (pycocotools)
frontend/src/
  api/ client.ts types.ts  store.ts (zustand: current user)
  App.tsx                  shell: sidebar nav, source + user chips, model-readiness dot
  checklist.ts             demo-checklist capability list (data only)
  pages/                   DashboardPage (command centre) ConnectSourcePage AnnotateHubPage
                           ReviewPage TeamPage ExportPage ProjectPage AnnotatePage (editor)
                           ChecklistPage
  components/              ui.tsx (Card/Button/Pill/StatTile/SegmentedProgress) icons.tsx
                           AddTasks OntologyEditor ConsensusReview ExportPanel
    editor/                ImageCanvas (konva) VideoEditor (+interpolate, FPS timeline)
                           AudioEditor (wavesurfer v7 + server peaks) TextEditor common.ts
deploy/                    Caddyfile, ec2-userdata.sh, AWS.md (full deployment guide)
```

### Seeded demo data (what `seed.py` builds)

Users: **Maya Chen** (annotator) · **Leo Martinez** (annotator #2, deliberately-perturbed labels for
the consensus beat) · **Sam Taylor** (reviewer). No auth — header dropdown switches user.

| id | Project | State after seed |
|---|---|---|
| 1 | CCTV Frame Audit (image, **hero**) | **empty** — "Awaiting data", filled by Beat-0 import (13 images incl. one object-free → `no_detections` flag demo) |
| 2 | Everyday Objects QA (image) | 80%, double-annotated subset, agreement 0.67–1.0, 3 pre-resolved consensus, 1 rejected |
| 3 | Support Ticket NER (text) | ~67%, double-annotated subset with span disagreements |
| 4 | Traffic Camera Tracking (video) | traffic.mp4 pre-tracked (real ByteTrack run at seed), crosswalk.mp4 fresh for live demo |
| 5 | Call Center Transcription (audio, not featured) | call_01 has a manual transcript; call_02/03 fresh for live whisper |

Media is synthetic-but-real: COCO val images, ffmpeg Ken-Burns pans over car/crowd photos (constant
24 fps — tracking genuinely works on them), macOS `say` speech clips (whisper transcribes them
correctly). The Beat-0 "S3 bucket" manifest points at these same assets.

---

## 3. Run locally

Prereqs: `uv` (or Python 3.12), Node 20+, ffmpeg (`brew install ffmpeg`).

```bash
make setup        # backend venv (uv, py3.12) + deps, spaCy model, npm install
make seed         # drop+recreate DB, copy assets, run real inference for seeded annotations
make backend      # terminal 1 → uvicorn on :8000
make frontend     # terminal 2 → vite on :5173 (proxies /api /media /health to :8000)
make test         # 26 backend tests
make reset-demo   # alias for seed — run between demo rehearsals
```

Open http://localhost:5173 and wait for the sidebar dot to read **models ready**
(first ever run downloads ~200 MB of weights; afterwards it's seconds).

Optional LLM provider: `cp .env.example backend/.env`, set `RUBRIC_LITELLM_MODEL`
(e.g. `anthropic/claude-sonnet-5` or `gpt-4o-mini`) + the matching API key env var, restart backend.

Docker parity check: `docker compose up --build` → http://localhost (the container self-seeds on an
empty `./data` volume).

### Environment variables (prefix `RUBRIC_`, read by `backend/app/config.py`)

| Var | Default | Purpose |
|---|---|---|
| `RUBRIC_DATA_DIR` | `<repo>/data` (`/data` in Docker) | SQLite file + media root |
| `RUBRIC_DB_URL` | derived SQLite | set to Postgres URL to swap DBs |
| `RUBRIC_LITELLM_MODEL` | *(empty = LLM disabled)* | any LiteLLM model string |
| `RUBRIC_WARMUP_MODELS` | `true` | set `false` to skip model loading (fast API-only boots, used by tests) |
| `RUBRIC_YOLO_MODEL` / `RUBRIC_SAM_MODEL` / `RUBRIC_WHISPER_MODEL` / `RUBRIC_SPACY_MODEL` | yolo11n.pt / mobile_sam.pt / base / en_core_web_sm | model choices |
| `SITE_ADDRESS` (compose→Caddy) | `:80` | set a domain for automatic HTTPS |

---

## 4. The AWS deployment (already live)

### Inventory — everything that exists in the account

| Resource | Value |
|---|---|
| AWS profile / account / region | `research` / `878994320278` / `us-east-1` |
| EC2 instance | `i-068e97eed365d6117`, **t4g.large** (2 vCPU Graviton, 8 GB), Ubuntu 24.04 **arm64**, 30 GB gp3, tag `Name=rubric-a-poc` |
| Public IP | **3.89.141.176** (ephemeral — changes on stop/start; no Elastic IP yet) |
| Security group | `rubric-a-sg` (sg-03df94ef8d92f6740): 80+443 from 0.0.0.0/0, **22 only from 67.86.158.40/32** (the IP at deploy time — update if yours changes) |
| SSH key | key pair `rubric-a-key`, private key at **`~/.ssh/rubric-a-key.pem`** (local Mac only — back it up; it can't be re-downloaded) |
| App location on box | `/opt/rubric-a` — this repo rsynced; `docker compose` runs `app` + `caddy`; data volume at `/opt/rubric-a/data` |
| Cost | ≈ $49/mo instance + ~$3 EBS + ~$3.6 IPv4, 24/7 |

### Everyday operations

```bash
IP=3.89.141.176
KEY=~/.ssh/rubric-a-key.pem

ssh -i $KEY ubuntu@$IP                                   # shell on the box
curl http://$IP/health                                   # liveness + model readiness

# reset demo data (Beats 0/3 mutate state — run before every client demo)
ssh -i $KEY ubuntu@$IP "cd /opt/rubric-a && sudo docker compose exec -T app python -m seed.seed"

# logs
ssh -i $KEY ubuntu@$IP "cd /opt/rubric-a && sudo docker compose logs -f app"

# stop/start to save money (⚠ public IP changes on start unless you attach an Elastic IP)
aws ec2 stop-instances  --instance-ids i-068e97eed365d6117 --profile research
aws ec2 start-instances --instance-ids i-068e97eed365d6117 --profile research
aws ec2 describe-instances --instance-ids i-068e97eed365d6117 --profile research \
  --query "Reservations[0].Instances[0].PublicIpAddress" --output text     # new IP
```

### Deploying code changes (the loop we've been using)

```bash
cd "/Volumes/X10 Pro 1/work/RCX/playground/annotator"

rsync -az -e "ssh -i ~/.ssh/rubric-a-key.pem" \
  --exclude .venv --exclude node_modules --exclude data --exclude frontend/dist --exclude .git \
  --exclude "*.pt" --exclude __pycache__ --exclude .pytest_cache \
  ./ ubuntu@3.89.141.176:/opt/rubric-a/

ssh -i ~/.ssh/rubric-a-key.pem ubuntu@3.89.141.176 \
  "cd /opt/rubric-a && sudo docker compose up -d --build"
```

Docker layer caching makes incremental rebuilds fast (torch + weights layers only rebuild if
`pyproject.toml`/Dockerfile change). The `./data` volume **persists across deploys** — no reseed needed
unless you want pristine demo state.

**Gotcha observed once:** running the reseed in the same command chain as `compose up -d --build` raced
the container restart and left an empty DB. If the dashboard is ever empty after a deploy, just run the
reseed command again on its own.

### Changing the deployment

- **HTTPS + domain**: point DNS at the IP, set `SITE_ADDRESS=demo.example.com` in `/opt/rubric-a/.env`,
  `sudo docker compose up -d`. Caddy auto-provisions Let's Encrypt.
- **Stable IP**: `aws ec2 allocate-address` + `associate-address` (profile `research`).
- **Enable LLM on the server**: add `RUBRIC_LITELLM_MODEL=...` + provider key to `/opt/rubric-a/.env`,
  `sudo docker compose up -d`.
- **SSH from a new location**: `aws ec2 authorize-security-group-ingress --group-id sg-03df94ef8d92f6740
  --protocol tcp --port 22 --cidr <your-ip>/32 --profile research`.
- Full deployment rationale + the ECS-Express-Mode alternative: `deploy/AWS.md`.
  (Researched 2026-current: **App Runner is closed to new customers, Copilot CLI is EOL, never put
  SQLite on EFS** — don't revisit those paths.)

---

## 5. API surface cheat-sheet (all under `/api`, no auth)

```
GET  /health                                  model readiness (gates AI buttons)
GET  /projects | /projects/{id}               with computed stats (progress/quality/agreement/flagged)
POST /projects                                {name, modality, description?, guidelines?, labels?}
                                              control_type derived from modality; labels default to
                                              the modality's starter ontology (app/ontology.py)
GET  /projects/{id}/tasks?status=&limit=      grid page incl. preview boxes + auto_label badges
GET  /tasks/{id}                              task + annotations + predictions
GET  /tasks/{id}/waveform                     server-computed audio peaks (wavesurfer)
POST /tasks/{id}/annotations                  submit (upserts per task+user); PATCH /annotations/{id}
POST /annotations/{id}/review                 approve|reject
POST /tasks/{id}/predict {provider}           sync pred (image/text) or 202 job (video/audio/llm)
POST /tasks/{id}/sam {points:[{x,y,positive}]} interactive segment (percent coords), not persisted
POST /projects/{id}/auto-annotate             {provider, confidence_threshold} → 202 batch job
GET  /jobs/{id} | /projects/{id}/jobs?active  poll targets
GET  /projects/{id}/review-queue              per-task annotator sets + agreement + resolved flag
GET  /tasks/{id}/agreement                    score + matches/only_a/only_b/label_conflicts
POST /tasks/{id}/consensus                    ground-truth annotation + verdicts on sources
GET  /projects/{id}/ontology/usage            per-label usage counts
PUT  /projects/{id}/ontology                  {labels, renames} → cascades (see §2.5)
POST /projects/{id}/tasks/upload              multipart files → tasks (probed meta)
POST /projects/{id}/tasks/text                pasted text → one task per paragraph
GET  /projects/{id}/export?format=coco|yolo|json|jsonl&include=approved|all
GET  /data-sources … /connect /files /import /reset    Beat-0 flow
GET  /stats/dashboard | /users
```

---

## 6. Known limitations / notes for future sessions

- **No auth** — users are a seeded dropdown (by design for the POC).
- **Browser-automation testing caveat**: Chrome defers `<video>`/media loading and (by default)
  react-query polling in hidden tabs. The app sets `refetchIntervalInBackground: true`, but video
  frames only render in a *visible* tab — automated screenshots of the video editor show a black
  frame while the overlays/timeline still render. Not a product bug.
- **Video annotation UX** is scrub + draw + keyframe-on-drag; no track merge/split UI (post-POC).
- **Consensus merge** is capped at accept-A / accept-B / merge-union (per plan; no per-item cherry-pick).
- **LLM batch auto-annotate** is capped at 6 tasks/run (cost/latency guard); local YOLO is the default.
- **Uploads** trust file extension + probe (no virus scanning/content moderation — sandbox only).
- The batch **flag rule** is: no detections OR >⅓ of detections below the chosen threshold
  (`backend/app/routers/predict.py`); detector floor is `conf=0.3` (`ai/yolo_detect.py`) — tune these
  if a demo dataset flags too much/little.
- Seed asserts the double-annotator agreement spread lands in a sane band; if you change perturbation
  or assets and the assert trips, adjust in `seed/seed.py`.
- Local dev servers used in the last session: uvicorn on :8000, vite on :5173 (both plain `nohup`,
  not daemonized — they die with the machine; just `make backend` / `make frontend` again).

## 7. Natural next steps (none started)

Elastic IP + domain + HTTPS · simple auth (even a shared token) · S3-presigned media storage
(abstraction ready behind `MEDIA_ROOT`) · Postgres via `RUBRIC_DB_URL` · task delete/reassign UI ·
video track editing (merge/split/outside toggle) · per-item consensus cherry-pick · CI (pytest + tsc).

**Version control:** the code lives at **https://github.com/e-ndrus/annotator** (SSH remote
`git@github.com:e-ndrus/annotator.git`, branch `main`). The server copy at `/opt/rubric-a` is still
updated via the rsync loop in §4; switching it to `git pull` is a fine future cleanup.
