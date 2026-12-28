from datetime import UTC, datetime


def utc_string(value: datetime) -> str:
    return (
        value.astimezone(UTC).isoformat(timespec="microseconds").replace("+00:00", "Z")
    )


def now() -> str:
    return utc_string(datetime.now(UTC))
