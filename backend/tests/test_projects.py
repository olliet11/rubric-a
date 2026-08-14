"""Project creation: POST /api/projects."""


def test_create_project_with_explicit_ontology(client):
    r = client.post("/api/projects", json={
        "name": "  Storefront CCTV  ",
        "modality": "image",
        "description": " audit clips ",
        "guidelines": " box every visible person ",
        "labels": [{"name": " person ", "color": "#111", "hotkey": "1"},
                   {"name": "car", "color": "#222"}],
    })
    assert r.status_code == 201
    p = r.json()
    assert p["name"] == "Storefront CCTV"  # trimmed
    assert p["description"] == "audit clips"
    assert p["guidelines"] == "box every visible person"
    assert p["label_config"]["control_type"] == "rectanglelabels"  # derived from modality
    assert [lb["name"] for lb in p["label_config"]["labels"]] == ["person", "car"]
    assert "hotkey" not in p["label_config"]["labels"][1]  # omitted when unset
    assert p["stats"]["total"] == 0 and p["featured"] is True

    # and it shows up in the list with stats attached
    listed = client.get("/api/projects").json()
    assert [x["id"] for x in listed] == [p["id"]]
    assert listed[0]["stats"]["progress_pct"] == 0


def test_create_project_defaults_to_starter_ontology_per_modality(client):
    expected = {
        "image": ("rectanglelabels", ["person", "car", "dog"]),
        "text": ("labels", ["PERSON", "ORG", "DATE"]),
        "video": ("videorectangle", ["person", "car", "truck"]),
        "audio": ("audiolabels", ["speech", "noise"]),
    }
    for modality, (control_type, labels) in expected.items():
        cfg = client.post("/api/projects", json={"name": modality, "modality": modality}).json()["label_config"]
        assert cfg["control_type"] == control_type
        assert [lb["name"] for lb in cfg["labels"]] == labels
        assert all(lb["color"].startswith("#") for lb in cfg["labels"])


def test_created_project_accepts_tasks_and_ontology_edits(client):
    pid = client.post("/api/projects", json={
        "name": "Tickets", "modality": "text", "labels": [{"name": "PERSON", "color": "#111"}],
    }).json()["id"]

    created = client.post(f"/api/projects/{pid}/tasks/text", json={"text": "Ada works at Acme.\n\nBob does too."})
    assert created.status_code == 201
    assert len(created.json()["created"]) == 2
    assert client.get(f"/api/projects/{pid}").json()["stats"]["total"] == 2

    r = client.put(f"/api/projects/{pid}/ontology", json={
        "labels": [{"name": "ORG", "color": "#222", "hotkey": "1"}], "renames": {"PERSON": "ORG"},
    })
    assert r.status_code == 200
    assert [lb["name"] for lb in r.json()["label_config"]["labels"]] == ["ORG"]
    assert r.json()["label_config"]["control_type"] == "labels"  # preserved by the edit


def test_create_project_rejects_bad_input(client):
    bad = [
        {"name": "  ", "modality": "image"},                                     # blank name
        {"name": "P", "modality": "hologram"},                                   # unknown modality
        {"name": "P", "modality": "image", "labels": [{"name": " "}]},           # blank label
        {"name": "P", "modality": "image",
         "labels": [{"name": "person"}, {"name": "person"}]},                    # duplicate labels
    ]
    for body in bad:
        assert client.post("/api/projects", json=body).status_code == 422
    assert client.get("/api/projects").json() == []
