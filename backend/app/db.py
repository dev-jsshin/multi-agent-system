"""Postgres 연결 풀 — 단일 asyncpg.Pool 을 모든 persistence 모듈이 공유.

부팅 시 `init_pool()` 한 번, 종료 시 `close_pool()`. 그 외에는 `get_pool()`
또는 `acquire()` 컨텍스트로 사용.

쿼리 파라미터는 asyncpg 의 `$1, $2` numbered placeholder 를 직접 쓴다 — ORM
오버헤드 없이 SQL 그대로. 트랜잭션은 `async with conn.transaction():` 패턴.

`POSTGRES_DSN` env (없으면 docker-compose 의 dev 기본값) 로 연결.
"""
from __future__ import annotations

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import asyncpg

DEFAULT_DSN = "postgresql://multi_agent:multi_agent_dev@localhost:5433/multi_agent"


def dsn() -> str:
    return os.environ.get("POSTGRES_DSN", DEFAULT_DSN)


_pool: asyncpg.Pool | None = None


async def init_pool(min_size: int = 2, max_size: int = 10) -> asyncpg.Pool:
    """앱 lifespan 시작 시 한 번. 재호출은 기존 풀 그대로 반환."""
    global _pool
    if _pool is not None:
        return _pool
    _pool = await asyncpg.create_pool(
        dsn=dsn(),
        min_size=min_size,
        max_size=max_size,
        command_timeout=30,
    )
    return _pool


async def close_pool() -> None:
    global _pool
    if _pool is None:
        return
    await _pool.close()
    _pool = None


def get_pool() -> asyncpg.Pool:
    if _pool is None:
        raise RuntimeError(
            "DB pool not initialized — call init_pool() during lifespan startup."
        )
    return _pool


@asynccontextmanager
async def acquire() -> AsyncIterator[asyncpg.Connection]:
    """짧은 헬퍼: `async with acquire() as conn:` 으로 한 connection 빌림."""
    pool = get_pool()
    async with pool.acquire() as conn:
        yield conn
