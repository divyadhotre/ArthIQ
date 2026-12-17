# Monitoring & Observability

ArthIQ emits structured JSON logs with `X-Request-ID` correlation and redacts sensitive financial/auth fields in `backend/app/core/logging.py`.
OpenTelemetry/Prometheus exporter wiring and alerting dashboards will be added in later phases.
