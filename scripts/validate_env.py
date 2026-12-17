"""Validate ArthIQ environment configuration without printing secret values."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import Settings  # noqa: E402


def main() -> int:
    env_path = ROOT_DIR / ".env"
    if not env_path.exists():
        print("Notice: .env not found; validating against .env.example defaults.")
        env_path = ROOT_DIR / ".env.example"

    settings = Settings(_env_file=env_path)
    print("Environment configuration validated successfully:")
    print(json.dumps(settings.safe_summary(), indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
