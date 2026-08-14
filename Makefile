PY := backend/.venv/bin/python
UVICORN := backend/.venv/bin/uvicorn

.PHONY: setup seed dev backend frontend build test reset-demo

setup:
	cd backend && uv venv --python 3.12 .venv && uv pip install --python .venv/bin/python -e ".[dev]"
	$(PY) -m spacy download en_core_web_sm
	cd frontend && npm install

seed:
	cd backend && .venv/bin/python -m seed.seed

reset-demo: seed

backend:
	cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000

frontend:
	cd frontend && npm run dev

dev:
	@echo "Run 'make backend' and 'make frontend' in two terminals."

build:
	cd frontend && npm run build

test:
	cd backend && .venv/bin/python -m pytest tests -q
