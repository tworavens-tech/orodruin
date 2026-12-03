"""Fixed, read-only gateway for the local RF simulation host."""

import json
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from fastapi import APIRouter, HTTPException

router = APIRouter(prefix="/api/rfsim", tags=["rfsim"])
_SNAPSHOT_URL = "http://127.0.0.1:8000/api/host/snapshot"
_MAX_BYTES = 18 * 1024 * 1024


@router.get("/snapshot")
def snapshot():
    """Return the known local simulation snapshot without forwarding client input."""
    request = Request(_SNAPSHOT_URL, headers={"Accept": "application/json"})
    try:
        with urlopen(request, timeout=120) as response:
            raw = response.read(_MAX_BYTES + 1)
            status = response.status
    except HTTPError as exc:
        raise HTTPException(502, "RF simulation service returned an error") from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise HTTPException(503, "RF simulation service is unavailable") from exc
    if status != 200:
        raise HTTPException(502, "RF simulation service returned an error")
    if len(raw) > _MAX_BYTES:
        raise HTTPException(502, "RF simulation snapshot exceeds gateway limit")
    try:
        data = json.loads(raw)
    except (TypeError, ValueError) as exc:
        raise HTTPException(502, "RF simulation service returned invalid JSON") from exc
    if not isinstance(data, dict) or data.get("schema_version") != "1":
        raise HTTPException(502, "RF simulation service returned an unsupported snapshot")
    return data
