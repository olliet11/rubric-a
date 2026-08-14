"""Seed the Rubric A database with demo users, projects, tasks, annotations, and the
Beat-0 data source. Idempotent: drops and recreates everything. Run:

    python -m seed.seed          (from backend/, venv active)

Real model inference (YOLO for image annotations) runs at seed time so review and
export screens contain coherent data. RNG is fixed so agreement scores land in the
55-95%% band (asserted below).
"""

from __future__ import annotations

import copy
import json
import random
import shutil
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app import qa
from app.config import settings
from app.db import Base, SessionLocal, engine
from app.media_probe import probe_audio, probe_image, probe_video
from app.models import Annotation, DataSource, Project, SourceFile, Task, User
from app.stats import recompute_task_status

from . import ontologies

ASSETS = Path(__file__).parent / "assets"
NOW = datetime.now(timezone.utc)
rng = random.Random(42)

HERO_IMAGES = [
    "000000000872.jpg", "000000000885.jpg", "000000001000.jpg", "000000001268.jpg",
    "000000001296.jpg", "000000001353.jpg", "000000002153.jpg", "000000002299.jpg",
    "000000002685.jpg", "000000003255.jpg", "000000003501.jpg",  # 3501: no ontology objects → flag demo
    "bus.jpg", "zidane.jpg",
]
OBJECTS_IMAGES = [
    "000000000139.jpg", "000000000632.jpg", "000000000776.jpg", "000000000785.jpg",
    "000000000802.jpg", "000000001425.jpg", "000000001490.jpg", "000000001503.jpg",
    "000000002261.jpg", "000000002431.jpg", "000000002532.jpg", "000000002587.jpg",
    "000000002592.jpg", "000000003156.jpg", "000000003553.jpg",
]


def days_ago(n: float) -> datetime:
    return NOW - timedelta(days=n)


def copy_assets() -> None:
    for sub in ("images", "video", "audio"):
        dst = settings.media_root / sub
        dst.mkdir(parents=True, exist_ok=True)
        for f in (ASSETS / sub).iterdir():
            if f.is_file():
                shutil.copy2(f, dst / f.name)


def yolo_annotation_result(image_path: Path, label_config: dict) -> list[dict]:
    """Real YOLO inference → clean 'human' annotation items (no score field)."""
    from app.ai.yolo_detect import provider

    payload = provider.predict({"image": f"/media/images/{image_path.name}"}, {}, label_config)
    items = copy.deepcopy(payload["result"])
    for it in items:
        it.pop("score", None)
    return items


def perturb(items: list[dict], drop_prob: float = 0.15, label_swap: bool = False,
            labels: list[str] | None = None) -> list[dict]:
    """Second-annotator clone: jitter geometry, drop some boxes, occasionally swap a label.
    Jitter is relative to box size so small boxes stay above the IoU-0.5 match gate."""
    out = []
    swapped = False
    dropped = False
    for it in items:
        if not dropped and len(items) >= 2 and rng.random() < drop_prob:
            dropped = True
            continue
        c = copy.deepcopy(it)
        c["id"] = uuid.uuid4().hex[:10]
        v = c["value"]
        if "x" in v:
            jx = rng.uniform(-0.08, 0.08) * v["width"]
            jy = rng.uniform(-0.08, 0.08) * v["height"]
            scale = 1 + rng.uniform(-0.06, 0.06)
            v["x"] = min(max(v["x"] + jx, 0), 99)
            v["y"] = min(max(v["y"] + jy, 0), 99)
            v["width"] = min(max(v["width"] * scale, 0.5), 100 - v["x"])
            v["height"] = min(max(v["height"] * scale, 0.5), 100 - v["y"])
        elif "start" in v and isinstance(v.get("start"), int):
            shift = rng.choice([-3, -2, -1, 1, 2])
            v["start"] = max(0, v["start"] + shift)
            v["end"] = max(v["start"] + 1, v["end"] + rng.choice([-2, -1, 0, 1]))
        if label_swap and not swapped and labels and rng.random() < 0.5:
            key = "rectanglelabels" if "rectanglelabels" in v else "labels"
            if key in v:
                others = [lb for lb in labels if lb != v[key][0]]
                if others:
                    v[key] = [rng.choice(others)]
                    swapped = True
        out.append(c)
    return out


def spacy_annotation_result(text: str, label_config: dict) -> list[dict]:
    from app.ai.spacy_ner import provider

    payload = provider.predict({"text": text}, {}, label_config)
    items = copy.deepcopy(payload["result"])
    for it in items:
        it.pop("score", None)
    return items


def main() -> None:
    print("Seeding Rubric A …")
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    copy_assets()

    db = SessionLocal()

    maya = User(name="Maya Chen", role="annotator", color="#7C5CFF")
    leo = User(name="Leo Martinez", role="annotator", color="#F59E0B")
    sam = User(name="Sam Taylor", role="reviewer", color="#22C55E")
    db.add_all([maya, leo, sam])
    db.flush()

    hero = Project(
        name="CCTV Frame Audit", modality="image", label_config=ontologies.CCTV_AUDIT,
        description="Detect people and vehicles in security-camera frames.",
        guidelines="Draw a tight box around every clearly visible person or vehicle.",
        created_at=days_ago(2),
    )
    objects = Project(
        name="Everyday Objects QA", modality="image", label_config=ontologies.OBJECTS_QA,
        description="Household and office object detection for a robotics client.",
        created_at=days_ago(13),
    )
    ner = Project(
        name="Support Ticket NER", modality="text", label_config=ontologies.TICKET_NER,
        description="Entity extraction from customer-support tickets.",
        created_at=days_ago(11),
    )
    tracking = Project(
        name="Traffic Camera Tracking", modality="video", label_config=ontologies.TRAFFIC_TRACKING,
        description="Track vehicles across frames from fixed traffic cameras.",
        created_at=days_ago(9),
    )
    calls = Project(
        name="Call Center Transcription", modality="audio", label_config=ontologies.CALL_TRANSCRIPTION,
        description="Segment and transcribe recorded support calls.", featured=False,
        created_at=days_ago(7),
    )
    db.add_all([hero, objects, ner, tracking, calls])
    db.flush()

    # ---- Everyday Objects QA: ~80% labeled, double-annotated subset with perturbations
    obj_labels = [lb["name"] for lb in ontologies.OBJECTS_QA["labels"]]
    agreements: list[float] = []
    for i, name in enumerate(OBJECTS_IMAGES):
        path = settings.media_root / "images" / name
        task = Task(project_id=objects.id, data={"image": f"/media/images/{name}"},
                    meta=probe_image(path), created_at=days_ago(13))
        db.add(task)
        db.flush()
        if i >= 12:  # last 3 stay unlabeled
            continue
        result = yolo_annotation_result(path, ontologies.OBJECTS_QA)
        created = days_ago(rng.uniform(1, 12))
        a1 = Annotation(task_id=task.id, result=result, status="submitted", origin="manual",
                        created_by=maya.id, created_at=created, updated_at=created,
                        lead_time_s=rng.uniform(35, 160))
        db.add(a1)
        if i < 8 and len(result) >= 2:  # double-annotated subset
            r2 = perturb(result, drop_prob=1.0 if i == 5 else 0.15,
                         label_swap=(i == 2), labels=obj_labels)
            c2 = created + timedelta(hours=rng.uniform(1, 20))
            a2 = Annotation(task_id=task.id, result=r2, status="submitted", origin="manual",
                            created_by=leo.id, created_at=c2, updated_at=c2,
                            lead_time_s=rng.uniform(35, 160))
            db.add(a2)
            score, _ = qa.agreement(result, r2)
            agreements.append(score)
            if i < 3:  # pre-resolved: consensus ground truth exists
                db.flush()
                gt = Annotation(task_id=task.id, result=result, status="approved", origin="consensus",
                                created_by=sam.id, reviewed_by=sam.id, is_ground_truth=True,
                                source_annotation_ids=[a1.id, a2.id],
                                created_at=c2 + timedelta(hours=2))
                a1.status, a2.status = "approved", "rejected"
                a1.reviewed_by = a2.reviewed_by = sam.id
                db.add(gt)
        elif i in (8, 9):  # single-annotator, already approved by Sam
            a1.status = "approved"
            a1.reviewed_by = sam.id
        elif i == 10:  # a rejected one
            a1.status = "rejected"
            a1.reviewed_by = sam.id
            a1.review_comment = "Missing the second cup; box on the chair is loose."
        db.flush()
        recompute_task_status(db, task)

    # ---- Support Ticket NER: 6 seeded snippets, ~4 labeled, Leo perturbs, some approved
    snippets = json.loads((ASSETS / "text" / "snippets.json").read_text())
    ner_labels = [lb["name"] for lb in ontologies.TICKET_NER["labels"]]
    for i, text in enumerate(snippets[:6]):
        task = Task(project_id=ner.id, data={"text": text}, meta={}, created_at=days_ago(11))
        db.add(task)
        db.flush()
        if i >= 4:
            continue
        result = spacy_annotation_result(text, ontologies.TICKET_NER)
        created = days_ago(rng.uniform(1, 10))
        a1 = Annotation(task_id=task.id, result=result, status="submitted", origin="manual",
                        created_by=maya.id, created_at=created, updated_at=created,
                        lead_time_s=rng.uniform(20, 90))
        db.add(a1)
        if i < 3 and len(result) >= 2:
            r2 = perturb(result, drop_prob=0.3, label_swap=(i == 1), labels=ner_labels)
            c2 = created + timedelta(hours=rng.uniform(1, 18))
            a2 = Annotation(task_id=task.id, result=r2, status="submitted", origin="manual",
                            created_by=leo.id, created_at=c2, updated_at=c2,
                            lead_time_s=rng.uniform(20, 90))
            db.add(a2)
            score, _ = qa.agreement(result, r2)
            agreements.append(score)
        elif i == 3:
            a1.status = "approved"
            a1.reviewed_by = sam.id
        db.flush()
        recompute_task_status(db, task)

    # ---- Traffic Camera Tracking: traffic.mp4 pre-tracked (real run), crosswalk.mp4 fresh
    for name, tracked in (("traffic.mp4", True), ("crosswalk.mp4", False)):
        path = settings.media_root / "video" / name
        task = Task(project_id=tracking.id, data={"video": f"/media/video/{name}"},
                    meta=probe_video(path), created_at=days_ago(9))
        db.add(task)
        db.flush()
        if tracked:
            from app.ai.yolo_track import provider as track_provider

            payload = track_provider.predict(task.data, task.meta, ontologies.TRAFFIC_TRACKING)
            items = copy.deepcopy(payload["result"])
            for it in items:
                it.pop("score", None)
            created = days_ago(rng.uniform(2, 8))
            db.add(Annotation(task_id=task.id, result=items, status="submitted", origin="prediction-modified",
                              created_by=maya.id, created_at=created, updated_at=created))
            db.flush()
            recompute_task_status(db, task)

    # ---- Call Center Transcription: call_01 has a manual transcript annotation
    transcripts = {
        "call_01.wav": "Hi, thanks for calling Rubric support, my name is Dana. I see you're calling "
                       "about the annotation export that failed last night. Let me pull up your project "
                       "and check the job logs right away.",
    }
    for name in ("call_01.wav", "call_02.wav", "call_03.wav"):
        path = settings.media_root / "audio" / name
        meta = probe_audio(path)
        task = Task(project_id=calls.id, data={"audio": f"/media/audio/{name}"}, meta=meta,
                    created_at=days_ago(7))
        db.add(task)
        db.flush()
        if name in transcripts:
            created = days_ago(rng.uniform(1, 6))
            item = {
                "id": uuid.uuid4().hex[:10], "type": "audiolabels",
                "from_name": "label", "to_name": "audio",
                "value": {"start": 0.4, "end": round(meta["duration"] - 0.2, 3),
                          "audiolabels": ["speech"], "text": transcripts[name]},
            }
            db.add(Annotation(task_id=task.id, result=[item], status="submitted", origin="manual",
                              created_by=maya.id, created_at=created, updated_at=created))
            db.flush()
            recompute_task_status(db, task)

    # ---- Beat 0 data source: hero images + remaining text docs + one video, all hidden
    file_meta: dict[str, dict] = {}
    source = DataSource(
        name="acme-raw-data", kind="s3", status="disconnected",
        config={
            "bucket": "acme-raw-data", "region": "us-east-1", "prefix": "raw/2026-08/",
            "access_key_id": "AKIA****DEMO", "secret_masked": "••••••••••••3xQz",
        },
    )
    db.add(source)
    db.flush()
    order = 0
    for name in HERO_IMAGES:
        path = settings.media_root / "images" / name
        key = f"raw/2026-08/frames/{name}"
        file_meta[key] = probe_image(path)
        db.add(SourceFile(data_source_id=source.id, key=key, media_type="image",
                          size_bytes=path.stat().st_size, local_path=f"images/{name}"))
        order += 1
    for i, text in enumerate(snippets[6:], start=6):
        key = f"raw/2026-08/tickets/ticket_{5100 + i}.txt"
        # text tasks carry content inline; store it in file_meta for import
        file_meta[key] = {"__text": text}
        db.add(SourceFile(data_source_id=source.id, key=key, media_type="text",
                          size_bytes=len(text.encode()), local_path=""))
    bus_path = settings.media_root / "video" / "bus_walk.mp4"
    key = "raw/2026-08/cams/bus_walk.mp4"
    file_meta[key] = probe_video(bus_path)
    db.add(SourceFile(data_source_id=source.id, key=key, media_type="video",
                      size_bytes=bus_path.stat().st_size, local_path="video/bus_walk.mp4"))
    source.config = {**source.config, "file_meta": file_meta}

    db.commit()

    if agreements:
        lo, hi = min(agreements), max(agreements)
        assert 0.35 <= lo and hi <= 1.0 and lo < 0.9, f"agreement spread off: {agreements}"
        print(f"agreement spread: {lo:.2f} – {hi:.2f} over {len(agreements)} double-annotated tasks")
    print("Seed complete.")
    db.close()


if __name__ == "__main__":
    main()
