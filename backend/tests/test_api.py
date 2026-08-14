def make_project(client, modality="image"):
    from app.db import SessionLocal
    from app.models import Project, Task, User

    with SessionLocal() as db:
        user = User(name="Test Annotator", role="annotator")
        reviewer = User(name="Test Reviewer", role="reviewer")
        project = Project(
            name="P", modality=modality,
            label_config={"control_type": "rectanglelabels", "labels": [{"name": "person", "color": "#fff"}]},
        )
        db.add_all([user, reviewer, project])
        db.flush()
        task = Task(project_id=project.id, data={"image": "/media/images/x.jpg"},
                    meta={"original_width": 100, "original_height": 100})
        db.add(task)
        db.commit()
        return project.id, task.id, user.id, reviewer.id


BOX = {
    "id": "r1", "type": "rectanglelabels", "from_name": "label", "to_name": "image",
    "original_width": 100, "original_height": 100,
    "value": {"x": 10, "y": 10, "width": 20, "height": 20, "rotation": 0, "rectanglelabels": ["person"]},
}


def test_health(client):
    assert client.get("/health").json()["ok"] is True


def test_annotation_lifecycle(client):
    pid, tid, uid, rid = make_project(client)

    r = client.post(f"/api/tasks/{tid}/annotations", json={"result": [BOX], "user_id": uid})
    assert r.status_code == 201
    ann = r.json()
    assert ann["status"] == "submitted"

    # task status recomputed
    task = client.get(f"/api/tasks/{tid}").json()
    assert task["status"] == "submitted"

    # resubmission by same user updates in place, not duplicates
    r2 = client.post(f"/api/tasks/{tid}/annotations", json={"result": [BOX, {**BOX, "id": "r2"}], "user_id": uid})
    assert r2.json()["id"] == ann["id"]
    assert len(client.get(f"/api/tasks/{tid}").json()["annotations"]) == 1

    # review approves
    r3 = client.post(f"/api/annotations/{ann['id']}/review", json={"verdict": "approved", "user_id": rid})
    assert r3.json()["status"] == "approved"
    stats = client.get(f"/api/projects/{pid}").json()["stats"]
    assert stats["approved"] == 1 and stats["quality_pct"] == 100.0


def test_consensus_flow(client):
    pid, tid, uid, rid = make_project(client)
    from app.db import SessionLocal
    from app.models import User

    with SessionLocal() as db:
        leo = User(name="Second", role="annotator")
        db.add(leo)
        db.commit()
        leo_id = leo.id

    a1 = client.post(f"/api/tasks/{tid}/annotations", json={"result": [BOX], "user_id": uid}).json()
    shifted = {**BOX, "id": "r9", "value": {**BOX["value"], "x": 12.0}}
    a2 = client.post(f"/api/tasks/{tid}/annotations", json={"result": [shifted], "user_id": leo_id}).json()
    assert a1["id"] != a2["id"]

    ag = client.get(f"/api/tasks/{tid}/agreement").json()
    assert 0 < ag["score"] <= 1.0

    r = client.post(
        f"/api/tasks/{tid}/consensus",
        json={"result": [BOX], "source_annotation_ids": [a1["id"], a2["id"]],
              "decisions": {str(a1["id"]): "approved", str(a2["id"]): "rejected"}, "user_id": rid},
    )
    gt = r.json()
    assert gt["is_ground_truth"] and gt["origin"] == "consensus"
    assert client.get(f"/api/tasks/{tid}").json()["status"] == "reviewed"

    queue = client.get(f"/api/projects/{pid}/review-queue").json()
    assert queue[0]["resolved"] is True
