"""Validated application configuration for ArthIQ."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

AppEnv = Literal["development", "test", "staging", "production"]


class Settings(BaseSettings):
    """Centralized, validated runtime settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    app_name: str = Field(default="ArthIQ", min_length=1)
    app_version: str = Field(default="0.1.0", min_length=1)
    app_env: AppEnv = "development"
    app_debug: bool = False
    api_v1_prefix: str = "/api/v1"
    default_currency: str = Field(default="INR")
    default_timezone: str = "Asia/Kolkata"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"] = "INFO"
    log_format: Literal["json", "text"] = "json"

    # Server & CORS
    backend_host: str = "0.0.0.0"
    backend_port: int = Field(default=8000, ge=1, le=65535)
    cors_origins: str = (
        "http://localhost:3000,http://127.0.0.1:3000,http://localhost:8081,http://127.0.0.1:8081"
    )
    trusted_proxy_ips: str = ""

    # Security & JWT
    jwt_secret_key: str = Field(
        default="CHANGE_ME_LOCAL_DEV_ONLY_AT_LEAST_32_CHARS",
        min_length=32,
    )
    jwt_algorithm: Literal["HS256"] = "HS256"
    access_token_expire_minutes: int = Field(default=15, ge=1, le=60)
    refresh_token_expire_days: int = Field(default=14, ge=1, le=90)
    password_min_length: int = Field(default=12, ge=10, le=128)

    # Database & Cache
    database_url: str = (
        "postgresql+psycopg://arthiq:CHANGE_ME_POSTGRES_DEV_PASSWORD@localhost:5432/arthiq_dev"
    )
    redis_url: str = "redis://localhost:6379/0"
    rate_limit_backend: Literal["memory", "redis"] = "memory"
    celery_broker_url: str = "redis://localhost:6379/1"
    celery_result_backend: str = "redis://localhost:6379/2"

    # Private Storage & Ingestion
    storage_backend: Literal["local", "s3"] = "local"
    local_storage_root: str = "./storage/private_documents"
    max_upload_size_bytes: int = Field(default=10_485_760, ge=1024, le=52_428_800)
    max_pdf_pages: int = Field(default=100, ge=1, le=500)
    tesseract_cmd: str = ""

    # AI Provider (Optional in Phase 01)
    llm_provider: Literal["none", "gemini", "openai", "anthropic", "ollama"] = "none"
    llm_model: str = ""
    llm_api_key: str = ""

    @field_validator("api_v1_prefix")
    @classmethod
    def validate_api_prefix(cls, value: str) -> str:
        """Ensure API prefix starts with '/' and has no trailing slash."""
        if not value.startswith("/"):
            raise ValueError("api_v1_prefix must start with '/'")
        return value.rstrip("/") or "/api/v1"

    @field_validator("default_currency", mode="before")
    @classmethod
    def validate_currency(cls, value: object) -> str:
        """Validate ISO 4217 3-letter uppercase currency format."""
        if not isinstance(value, str):
            raise ValueError("default_currency must be a string")
        normalized = value.strip().upper()
        if len(normalized) != 3 or not normalized.isalpha():
            raise ValueError("default_currency must be a 3-letter ISO 4217 code")
        return normalized

    @model_validator(mode="after")
    def validate_production_safety(self) -> Settings:
        """Reject insecure placeholder secrets or debug mode in staging/production."""
        if self.app_env in ("staging", "production"):
            if self.app_debug:
                raise ValueError("app_debug must be False in staging and production")
            if "CHANGE_ME" in self.jwt_secret_key:
                raise ValueError(
                    "jwt_secret_key must not use placeholder value in staging/production"
                )
            if "CHANGE_ME" in self.database_url:
                raise ValueError(
                    "database_url must not use placeholder credentials in staging/production"
                )
            if "*" in self.cors_origin_list:
                raise ValueError("cors_origins must not contain wildcard '*' in staging/production")
        return self

    @property
    def trusted_proxy_ip_list(self) -> set[str]:
        """Return set of explicitly trusted reverse-proxy peer IPs."""
        return {ip.strip() for ip in self.trusted_proxy_ips.split(",") if ip.strip()}

    @property
    def cors_origin_list(self) -> list[str]:
        """Return parsed list of allowed CORS origins."""
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    def safe_summary(self) -> dict[str, object]:
        """Return non-sensitive settings metadata safe for diagnostics."""
        return {
            "app_name": self.app_name,
            "app_version": self.app_version,
            "app_env": self.app_env,
            "api_v1_prefix": self.api_v1_prefix,
            "default_currency": self.default_currency,
            "default_timezone": self.default_timezone,
            "storage_backend": self.storage_backend,
            "llm_provider": self.llm_provider,
        }


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached validated Settings instance."""
    return Settings()
