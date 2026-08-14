import io


def make_project(client, modality):
    from app.db import SessionLocal
    from app.models import Project

    with SessionLocal() as db:
        p = Project(name=f"Up-{modality}", modality=modality,
                    label_config={"control_type": "rectanglelabels", "labels": [{"name": "person", "color": "#fff"}]})
        db.add(p)
        db.commit()
        return p.id


def png_bytes(w=32, h=20):
    from PIL import Image

    buf = io.BytesIO()
    Image.new("RGB", (w, h), (200, 30, 30)).save(buf, format="PNG")
    return buf.getvalue()


def test_image_upload_creates_task_with_meta(client):
    pid = make_project(client, "image")
    r = client.post(f"/api/projects/{pid}/tasks/upload",
                    files=[("files", ("photo one.png", png_bytes(), "image/png"))])
    assert r.status_code == 201
    body = r.json()
    assert body["errors"] == []
    task = body["created"][0]
    assert task["status"] == "unlabeled"
    assert task["meta"] == {"original_width": 32, "original_height": 20}
    # file is actually served
    assert client.get(task["data"]["image"]).status_code == 200


def test_multiple_files_and_bad_type_partial(client):
    pid = make_project(client, "image")
    r = client.post(
        f"/api/projects/{pid}/tasks/upload",
        files=[("files", ("a.png", png_bytes(), "image/png")),
               ("files", ("notes.txt", b"hello", "text/plain"))],
    )
    body = r.json()
    assert len(body["created"]) == 1
    assert len(body["errors"]) == 1 and "unsupported" in body["errors"][0]["error"]


def test_all_bad_files_is_422(client):
    pid = make_project(client, "image")
    r = client.post(f"/api/projects/{pid}/tasks/upload",
                    files=[("files", ("x.exe", b"MZ", "application/octet-stream"))])
    assert r.status_code == 422


def test_corrupt_image_rejected(client):
    pid = make_project(client, "image")
    r = client.post(f"/api/projects/{pid}/tasks/upload",
                    files=[("files", ("fake.png", b"not a png", "image/png"))])
    assert r.status_code == 422


def test_text_file_upload_inlines_content(client):
    pid = make_project(client, "text")
    r = client.post(f"/api/projects/{pid}/tasks/upload",
                    files=[("files", ("ticket.txt", "Maria at Acme needs help.".encode(), "text/plain"))])
    task = r.json()["created"][0]
    assert task["data"]["text"] == "Maria at Acme needs help."


def test_pasted_text_paragraphs(client):
    pid = make_project(client, "text")
    r = client.post(f"/api/projects/{pid}/tasks/text",
                    json={"text": "First ticket text.\n\nSecond ticket text.\n\n\n"})
    created = r.json()["created"]
    assert [t["data"]["text"] for t in created] == ["First ticket text.", "Second ticket text."]


def test_pasted_text_rejected_on_image_project(client):
    pid = make_project(client, "image")
    assert client.post(f"/api/projects/{pid}/tasks/text", json={"text": "hi"}).status_code == 422
