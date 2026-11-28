"""UTC time helpers. All timestamps are stored as naive UTC."""

from datetime import datetime, time, timezone


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def parse_time(value: str | None) -> time | None:
    if value is None:
        return None
    value = value.strip()
    for fmt in ("%H:%M:%S", "%H:%M"):
        try:
            return datetime.strptime(value, fmt).time()
        except ValueError:
            continue
    raise ValueError(f"Invalid time value: {value}")


def utc_today():
    return utcnow().date()


def as_naive_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is not None:
        return value.astimezone(timezone.utc).replace(tzinfo=None)
    return value


def within_shift(shift_start: time | None, shift_end: time | None, moment: datetime | None = None) -> bool:
    """True when moment is inside the shift. Handles shifts crossing midnight."""
    if shift_start is None or shift_end is None:
        return True
    now_time = (moment or utcnow()).time()
    if shift_start <= shift_end:
        return shift_start <= now_time <= shift_end
    return now_time >= shift_start or now_time <= shift_end


def minutes_between(start: datetime | None, end: datetime | None) -> int:
    if not start or not end:
        return 0
    return max(0, int((end - start).total_seconds() // 60))
