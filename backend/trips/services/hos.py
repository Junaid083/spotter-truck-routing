"""Turn driving time into clock time, with optional FMCSA hours-of-service stops.

A truck can't drive a 20-hour route in 20 hours: US property-carrying drivers must take a
30-minute break after 8 hours of driving and a 10-hour rest after 11 hours of driving. Those stops
shift when the truck reaches every later checkpoint, and so which hour's forecast applies there.

Simplified model (documented in the README): each 11-hour driving shift has one 30-minute break at
its 8-hour mark, and shifts are separated by 10-hour rests. The 14-hour on-duty window and the
70-hour/8-day cycle are not modelled.
"""

from __future__ import annotations

from dataclasses import dataclass

HOUR = 3600.0
SHIFT_DRIVE_S = 11 * HOUR
BREAK_AFTER_S = 8 * HOUR
BREAK_S = 0.5 * HOUR
REST_S = 10 * HOUR


@dataclass(frozen=True)
class Stop:
    kind: str  # "break" (30 min) or "rest" (10 h)
    drive_s: float  # driving time completed when the stop starts
    duration_s: float


def stops_for(total_drive_s: float, enabled: bool = True) -> list[Stop]:
    """The stops needed to drive ``total_drive_s``. No stop is taken at the very end of the trip."""
    if not enabled:
        return []
    stops: list[Stop] = []
    shift_start = 0.0
    while True:
        brk = shift_start + BREAK_AFTER_S
        if brk < total_drive_s:
            stops.append(Stop("break", brk, BREAK_S))
        rest = shift_start + SHIFT_DRIVE_S
        if rest < total_drive_s:
            stops.append(Stop("rest", rest, REST_S))
            shift_start = rest
        else:
            return stops


def elapsed_s(drive_s: float, stops: list[Stop]) -> float:
    """Clock time since departure when the truck has driven ``drive_s`` seconds.

    A stop that starts exactly at ``drive_s`` hasn't happened yet: the truck arrives, then stops.
    """
    return drive_s + sum(s.duration_s for s in stops if s.drive_s < drive_s)
