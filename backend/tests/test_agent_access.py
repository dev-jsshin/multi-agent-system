from app.persistence import upsert_custom_agent
from app.persistence.users import get_user_by_email


async def chat(client, agent: str):
    return await client.post("/chat", json={"agent": agent, "message": "안녕"})


async def add_agent(name: str, owner_id: int | None) -> None:
    await upsert_custom_agent(
        {"name": name, "model": "gemini-flash", "prompt": "-"}, owner_id=owner_id
    )


async def test_user_can_chat_with_builtin_and_system_agents(login):
    user = await login("alice@example.com")
    await add_agent("shared", owner_id=None)

    assert (await chat(user, "builtin")).status_code == 200
    assert (await chat(user, "shared")).status_code == 200


async def test_personal_agent_is_limited_to_owner_and_admin(login):
    alice = await login("alice@example.com")
    bob = await login("bob@example.com")
    admin = await login("admin@example.com", role="admin")
    owner = await get_user_by_email("alice@example.com")
    await add_agent("mine", owner_id=owner.id)

    assert (await chat(alice, "mine")).status_code == 200
    assert (await chat(admin, "mine")).status_code == 200
    assert (await chat(bob, "mine")).status_code == 403
