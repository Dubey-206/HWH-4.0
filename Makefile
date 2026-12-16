.PHONY: dev seed freeze-demo demo-cached test backend frontend

ROOT_DIR := $(CURDIR)
PYTHON := $(ROOT_DIR)/backend/.venv/bin/python

dev:
	@echo "Starting RunbookDrift backend (port 8000) and frontend (port 3000)..."
	@trap 'kill 0' EXIT; \
	(cd backend && $(PYTHON) -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000) & \
	(cd frontend && npm run dev) & \
	wait

backend:
	cd backend && $(PYTHON) -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

frontend:
	cd frontend && npm run dev

seed:
	PYTHONPATH=$(ROOT_DIR)/backend $(PYTHON) demo/seed_data/seed_hindsight.py

freeze-demo:
	PYTHONPATH=$(ROOT_DIR)/backend $(PYTHON) demo/freeze_demo.py

demo-cached:
	@echo "Starting RunbookDrift in OFFLINE CACHED demo mode (DEMO_MODE=cached)..."
	@trap 'kill 0' EXIT; \
	(cd backend && DEMO_MODE=cached $(PYTHON) -m uvicorn app.main:app --host 0.0.0.0 --port 8000) & \
	(cd frontend && npm run dev) & \
	wait

test:
	cd backend && $(PYTHON) -m pytest -v
