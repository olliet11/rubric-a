def seed_ontology_project(client):
    from app.db import SessionLocal
    from app.models import Annotation, Prediction, Project, Task, User

    with SessionLocal() as db:
        user = User(name="A", role="annotator")
        project = Project(
            name="Ont", modality="image",
            label_config={
                "control_type": "rectanglelabels",
                "labels": [{"name": "person", "color": "#111", "hotkey": "1"},
                           {"name": "car", "color": "#222", "hotkey": "2"}],
                "class_map": {"person": "person", "car": "car"},
            },
        )
        db.add_all([user, project])
        db.flush()
        task = Task(project_id=project.id, data={"image": "/media/images/x.jpg"},
                    meta={"original_width": 100, "original_height": 100})
        db.add(task)
        db.flush()

        def box(id_, label):
            return {"id": id_, "type": "rectanglelabels", "from_name": "label", "to_name": "image",
                    "value": {"x": 1, "y": 1, "width": 10, "height": 10, "rectanglelabels": [label]}}

        db.add(Annotation(task_id=task.id, result=[box("a", "person"), box("b", "car")],
                          status="submitted", created_by=user.id))
        db.add(Prediction(task_id=task.id, result=[box("p", "car")], model_version="test"))
        db.commit()
        return project.id, task.id


def test_usage_counts(client):
    pid, _ = seed_ontology_project(client)
    usage = client.get(f"/api/projects/{pid}/ontology/usage").json()
    assert usage == {"person": 1, "car": 2}


def test_add_and_modify_labels(client):
    pid, _ = seed_ontology_project(client)
    r = client.put(f"/api/projects/{pid}/ontology", json={
        "labels": [
            {"name": "person", "color": "#333", "hotkey": "1"},
            {"name": "car", "color": "#222", "hotkey": "2"},
            {"name": "bike", "color": "#444", "hotkey": "3"},
        ],
        "renames": {},
    })
    cfg = r.json()["label_config"]
    assert [lb["name"] for lb in cfg["labels"]] == ["person", "car", "bike"]
    assert cfg["labels"][0]["color"] == "#333"
    assert cfg["control_type"] == "rectanglelabels"  # untouched


def test_rename_cascades_into_results_and_class_map(client):
    pid, tid = seed_ontology_project(client)
    r = client.put(f"/api/projects/{pid}/ontology", json={
        "labels": [{"name": "pedestrian", "color": "#111", "hotkey": "1"},
                   {"name": "car", "color": "#222", "hotkey": "2"}],
        "renames": {"person": "pedestrian"},
    })
    assert r.json()["renamed_items"] == 1
    task = client.get(f"/api/tasks/{tid}").json()
    labels = [it["value"]["rectanglelabels"][0] for it in task["annotations"][0]["result"]]
    assert "pedestrian" in labels and "person" not in labels
    assert r.json()["label_config"]["class_map"]["person"] == "pedestrian"


def test_delete_strips_items(client):
    pid, tid = seed_ontology_project(client)
    r = client.put(f"/api/projects/{pid}/ontology", json={
        "labels": [{"name": "person", "color": "#111", "hotkey": "1"}],
        "renames": {},
    })
    body = r.json()
    assert body["deleted_labels"] == ["car"]
    assert body["stripped_items"] == 2  # one annotation item + one prediction item
    task = client.get(f"/api/tasks/{tid}").json()
    assert len(task["annotations"][0]["result"]) == 1
    assert task["predictions"][0]["result"] == []
    assert "car" not in body["label_config"].get("class_map", {})


def test_duplicate_names_rejected(client):
    pid, _ = seed_ontology_project(client)
    r = client.put(f"/api/projects/{pid}/ontology", json={
        "labels": [{"name": "person"}, {"name": "person"}], "renames": {}})
    assert r.status_code == 422
