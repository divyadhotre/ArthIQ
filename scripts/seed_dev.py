"""Idempotent CLI seed script for local ArthIQ development."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings  # noqa: E402
from app.core.database import get_session_factory  # noqa: E402
from app.core.seed import seed_system_reference_data  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed ArthIQ reference tables idempotently.")
    parser.add_argument(
        "--check-only",
        action="store_true",
        help="Validate imports and configuration without connecting to PostgreSQL.",
    )
    args = parser.parse_args()

    settings = get_settings()
    if args.check_only:
        print(f"Seed script ready for environment={settings.app_env}")
        return 0

    factory = get_session_factory(settings)
    with factory() as session:
        result = seed_system_reference_data(session)
        session.commit()
    print(f"Seed complete: {result}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
