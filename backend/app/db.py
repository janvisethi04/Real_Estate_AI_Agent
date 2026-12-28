import json
from typing import Optional
import asyncpg
import redis.asyncio as aioredis
from app.config import settings

_pg_pool: Optional[asyncpg.Pool] = None
_redis_client: Optional[aioredis.Redis] = None


def _asyncpg_dsn(url: str) -> str:
    return url.replace("postgresql+asyncpg://", "postgresql://")


async def init_db() -> asyncpg.Pool:
    global _pg_pool, _redis_client
    if _pg_pool is None:
        _pg_pool = await asyncpg.create_pool(
            dsn=_asyncpg_dsn(settings.DATABASE_URL),
            min_size=2,
            max_size=10,
        )
    if _redis_client is None:
        _redis_client = aioredis.from_url(settings.REDIS_URL, decode_responses=True)
    return _pg_pool


async def close_db() -> None:
    global _pg_pool, _redis_client
    if _pg_pool is not None:
        await _pg_pool.close()
        _pg_pool = None
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None


def get_pool() -> asyncpg.Pool:
    if _pg_pool is None:
        raise RuntimeError("Database pool is not initialized")
    return _pg_pool


def get_redis() -> aioredis.Redis:
    if _redis_client is None:
        raise RuntimeError("Redis client is not initialized")
    return _redis_client


async def publish_dashboard_event(event_type: str, data: dict) -> None:
    """Broadcast real-time updates to connected Broker Dashboard SSE clients."""
    try:
        r = get_redis()
        payload = json.dumps({"type": event_type, "data": data}, default=str)
        await r.publish("dashboard:events", payload)
    except Exception:
        pass
