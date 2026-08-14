import io
import json
import zipfile


def seed_export_project(client):
    from app.db import SessionLocal
    from app.models import Annotation, Project, Task, User

    with SessionLocal() as db:
        user = User(name="A", role="annotator")
        project = Project(
            name="Exp", modality="image",
            label_config={"control_type": "rectanglelabels",
                          "labels": [{"name": "person", "color": "#fff"}, {"name": "car", "color": "#0f0"}]},
        )
        db.add_all([user, project])
        db.flush()
        task = Task(project_id=project.id, data={"image": "/media/images/img1.jpg"},
                    meta={"original_width": 200, "original_height": 100}, status="reviewed")
        db.add(task)
        db.flush()
        result = [
            {"id": "r1", "type": "rectanglelabels", "from_name": "label", "to_name": "image",
             "original_width": 200, "original_height": 100,
             "value": {"x": 25.0, "y": 50.0, "width": 50.0, "height": 25.0, "rotation": 0,
                       "rectanglelabels": ["person"]}},
        ]
        db.add(Annotation(task_id=task.id, result=result, status="approved", created_by=user.id))
        db.commit()
        return project.id


def test_coco_roundtrip(client, tmp_path):
    pid = seed_export_project(client)
    coco = client.get(f"/api/projects/{pid}/export?format=coco").json()
    assert [c["name"] for c in coco["categories"]] == ["person", "car"]
    ann = coco["annotations"][0]
    # 25% of 200 = 50 px x, 50% of 100 = 50 px y, 50% of 200 = 100 w, 25% of 100 = 25 h
    assert ann["bbox"] == [50.0, 50.0, 100.0, 25.0]

    # validates with pycocotools
    from pycocotools.coco import COCO

    p = tmp_path / "coco.json"
    p.write_text(json.dumps(coco))
    c = COCO(str(p))
    assert len(c.getAnnIds()) == 1


def test_yolo_zip(client):
    pid = seed_export_project(client)
    blob = client.get(f"/api/projects/{pid}/export?format=yolo").content
    zf = zipfile.ZipFile(io.BytesIO(blob))
    names = zf.namelist()
    assert "classes.txt" in names and "dataset.yaml" in names
    label_file = next(n for n in names if n.startswith("labels/"))
    line = zf.read(label_file).decode().strip()
    cls, cx, cy, w, h = line.split()
    assert cls == "0"
    assert abs(float(cx) - 0.5) < 1e-6 and abs(float(cy) - 0.625) < 1e-6


def test_native_ground_truth_precedence(client):
    pid = seed_export_project(client)
    from app.db import SessionLocal
    from app.models import Annotation, Task

    with SessionLocal() as db:
        task = db.query(Task).filter_by(project_id=pid).first()
        db.add(Annotation(task_id=task.id, result=[{"id": "gt", "type": "rectanglelabels",
                                                    "value": {"x": 0, "y": 0, "width": 10, "height": 10,
                                                              "rectanglelabels": ["car"]}}],
                          status="approved", is_ground_truth=True, origin="consensus"))
        db.commit()
    native = client.get(f"/api/projects/{pid}/export?format=json").json()
    assert native["tasks"][0]["annotation"]["is_ground_truth"] is True
