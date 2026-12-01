"""Simple in-process cache with TTL (cache-aside).

Lives in the memory of one process: every ECS task has its own copy.
See docs/CACHE.md for why this is a problem with several instances.
"""

import socket
import time
from typing import Any

from app.core.config import settings


class TTLCache:
    def __init__(self, ttl_seconds: int) -> None:
        self.ttl = ttl_seconds
        self._data: dict[str, tuple[float, Any]] = {}  # key -> (expires_at, value)
        self.hits = 0
        self.misses = 0

    def get(self, key: str) -> Any | None:
        item = self._data.get(key)
        if item and item[0] > time.monotonic():
            self.hits += 1
            return item[1]
        self.misses += 1
        return None

    def set(self, key: str, value: Any) -> None:
        self._data[key] = (time.monotonic() + self.ttl, value)

    def stats(self) -> dict:
        total = self.hits + self.misses
        return {
            "enabled": settings.CACHE_ENABLED,
            "ttl_seconds": self.ttl,
            "instance": socket.gethostname(),
            "hits": self.hits,
            "misses": self.misses,
            "hit_rate": round(self.hits / total, 3) if total else None,
        }


cache = TTLCache(ttl_seconds=settings.CACHE_TTL_SECONDS)
