"""Export FastAPI OpenAPI v1 schema to packages/contracts/openapi/openapi.v1.json."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import Settings  # noqa: E402
from app.main import create_app  # noqa: E402


def main() -> int:
    settings = Settings(
        _env_file=None,
        app_env="development",
        log_level="WARNING",
    )
    app = create_app(settings=settings)
    schema = app.openapi()

    output_path = ROOT_DIR / "packages" / "contracts" / "openapi" / "openapi.v1.json"
    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(schema, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(f"Exported OpenAPI schema to {output_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
