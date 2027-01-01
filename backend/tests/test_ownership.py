import pytest

from app.db import acquire
from app.persistence import init_threads
from app.persistence.users import delete_user, get_user_by_email


async def send(client, thread_id: str, message: str = "안녕"):
    return await client.post(
        "/chat", json={"agent": "echo", "message": message, "thread_id": thread_id}
    )


@pytest.fixture
async def alice(login):
    client = await login("alice@example.com")
    assert (await send(client, "t-alice", "앨리스의 대화")).status_code == 200
    return client


@pytest.fixture
async def bob(login):
    return await login("bob@example.com")


async def test_owner_can_use_own_thread(alice):
    listed = (await alice.get("/threads")).json()["threads"]
    assert [t["id"] for t in listed] == ["t-alice"]

    assert (await send(alice, "t-alice", "두 번째")).status_code == 200
    detail = (await alice.get("/threads/t-alice")).json()
    assert detail["message_count"] == 2
    assert len(detail["messages"]) == 4

    assert (await alice.patch("/threads/t-alice", json={"title": "새 제목"})).status_code == 200
    assert (await alice.delete("/threads/t-alice")).status_code == 200
    assert (await alice.get("/threads/t-alice")).status_code == 404


async def test_list_hides_other_users_threads(alice, bob):
    assert (await bob.get("/threads")).json()["threads"] == []


async def test_cannot_read_rename_or_delete_others_thread(alice, bob):
    assert (await bob.get("/threads/t-alice")).status_code == 404
    assert (await bob.patch("/threads/t-alice", json={"title": "x"})).status_code == 404
    assert (await bob.delete("/threads/t-alice")).status_code == 404

    detail = (await alice.get("/threads/t-alice")).json()
    assert detail["title"] == "앨리스의 대화"
    assert len(detail["messages"]) == 2


async def test_cannot_continue_others_thread(alice, bob):
    assert (await send(bob, "t-alice", "끼어들기")).status_code == 404

    detail = (await alice.get("/threads/t-alice")).json()
    assert detail["message_count"] == 1
    assert len(detail["messages"]) == 2
    assert (await bob.get("/runs")).json()["runs"] == []


async def test_admin_cannot_open_others_thread(alice, login):
    admin = await login("admin@example.com", role="admin")
    assert (await admin.get("/threads")).json()["threads"] == []
    assert (await admin.get("/threads/t-alice")).status_code == 404


async def test_runs_are_scoped_to_user(alice, bob):
    run = (await alice.get("/runs")).json()["runs"][0]
    assert run["status"] == "complete"
    assert (await alice.get(f"/runs/{run['id']}")).status_code == 200

    assert (await bob.get("/runs")).json()["runs"] == []
    assert (await bob.get("/runs", params={"thread_id": "t-alice"})).json()["runs"] == []
    assert (await bob.get(f"/runs/{run['id']}")).status_code == 404


async def test_admin_sees_all_runs(alice, login):
    admin = await login("admin@example.com", role="admin")
    runs = (await admin.get("/runs")).json()["runs"]
    assert len(runs) == 1
    assert (await admin.get(f"/runs/{runs[0]['id']}")).status_code == 200


async def test_thread_of_deleted_user_cannot_be_claimed(alice, bob):
    user = await get_user_by_email("alice@example.com")
    await delete_user(user.id)
    assert (await send(bob, "t-alice")).status_code == 404


async def test_existing_table_is_migrated(pool, login):
    """user_id 가 없던 시절의 행은 남지만 아무에게도 보이지 않는다."""
    async with acquire() as conn:
        await conn.execute("ALTER TABLE threads DROP COLUMN user_id")
        await conn.execute(
            "INSERT INTO threads (id, agent, created_at, updated_at) VALUES ('old', 'echo', 1, 1)"
        )
    await init_threads()
    await init_threads()

    user = await login("carol@example.com")
    assert (await user.get("/threads")).json()["threads"] == []
    assert (await send(user, "old")).status_code == 404
    async with acquire() as conn:
        assert await conn.fetchval("SELECT count(*) FROM threads WHERE id = 'old'") == 1
