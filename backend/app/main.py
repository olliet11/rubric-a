import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from . import ai
from .config import settings
from .db import Base, engine
from .routers import annotations, data_sources, export, jobs, predict, projects, review, tasks, uploads, users

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")

FRONTEND_DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    if settings.warmup_models:
        ai.start_warmup_thread()
    yield


app = FastAPI(title="Rubric A", lifespan=lifespan)

for r in (projects, tasks, annotations, predict, jobs, review, export, users, data_sources, uploads):
    app.include_router(r.router)


@app.get("/health")
def health():
    return {"ok": True, "models": ai.model_status()}


app.mount("/media", StaticFiles(directory=settings.media_root), name="media")

if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST / "assets"), name="assets")

    @app.get("/{full_path:path}")
    def spa_fallback(full_path: str):
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")
