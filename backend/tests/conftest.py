import os
import tempfile

os.environ["RUBRIC_DATA_DIR"] = tempfile.mkdtemp(prefix="rubric-test-")
os.environ["RUBRIC_WARMUP_MODELS"] = "false"

import pytest
from fastapi.testclient import TestClient

from app.db import Base, engine
from app.main import app


@pytest.fixture()
def client():
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    with TestClient(app) as c:
        yield c
