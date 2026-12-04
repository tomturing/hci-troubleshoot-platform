"""PAI 实际适配器的背压、取消与异常传播，不访问模型服务。"""

import asyncio
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock

import pytest

pytest.importorskip("pydantic_ai")

from app.adapters.agents.pai import pai_agent_adapter as module
from app.domain.agent_port import AgentUnavailableError
from app.services.prompt_audit import PromptAuditService


def adapter(monkeypatch, *, failing=False):
    state = {"produced": 0, "exited": False}

    class Stream:
        async def stream_text(self, *, delta):
            for index in range(1000):
                if failing and index == 1:
                    raise ValueError("model stream failed")
                state["produced"] += 1
                yield str(index)

    class Agent:
        @asynccontextmanager
        async def run_stream(self, user_prompt, *, message_history, model, deps, event_stream_handler):
            try:
                yield Stream()
            finally:
                state["exited"] = True

    monkeypatch.setattr(module, "_get_agent", lambda: Agent())
    monkeypatch.setattr(PromptAuditService, "write_prompt_audit", AsyncMock())
    instance = module.PaiAgentAdapter.__new__(module.PaiAgentAdapter)
    instance._scp = instance._acli = instance._kb = instance._openai_model = None
    return instance, state


@pytest.mark.asyncio
async def test_slow_consumer_is_bounded_and_close_reclaims_producers(monkeypatch):
    instance, state = adapter(monkeypatch)
    stream = instance.process(session_id="bounded", messages=[{"role": "user", "content": "test"}])
    await anext(stream)
    await asyncio.sleep(0.02)
    assert state["produced"] < 200
    await asyncio.wait_for(stream.aclose(), timeout=1)
    assert state["exited"]
    assert not [
        task
        for task in asyncio.all_tasks()
        if "PaiAgentAdapter.process.<locals>" in getattr(task.get_coro(), "__qualname__", "")
    ]


@pytest.mark.asyncio
async def test_model_error_reaches_consumer_instead_of_waiting_forever(monkeypatch):
    instance, state = adapter(monkeypatch, failing=True)
    stream = instance.process(session_id="error", messages=[{"role": "user", "content": "test"}])
    await anext(stream)
    with pytest.raises(AgentUnavailableError, match="model stream failed"):
        await asyncio.wait_for(anext(stream), timeout=1)
    assert state["exited"]
