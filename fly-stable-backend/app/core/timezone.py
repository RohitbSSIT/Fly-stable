from datetime import date, datetime
from zoneinfo import ZoneInfo


IST = ZoneInfo("Asia/Kolkata")


def today_ist() -> date:
    """Today's date in India. date.today() uses the server's zone (UTC in production), which is
    still the previous day between 00:00 and 05:30 IST."""
    return datetime.now(IST).date()
