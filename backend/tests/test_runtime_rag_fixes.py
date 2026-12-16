"""
Regression tests for backend runtime, streaming, chat session consistency,
TF-IDF incremental vector rebuilds, safe index replacement, and health diagnostics.
"""

import asyncio
import json
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.core.config import get_settings
from app.core.rate_limit import get_rate_limiter
from app.db.database import get_database_manager
from app.rag.document_loader import Document
from app.rag.embeddings import FastLocalEmbedding
from app.rag.vector_store import TheGrandoraVectorStore
from app.services.knowledge_service import KnowledgeService
from app.services.llm_service import LLMService, LLMStreamInterruptedError
from app.api import health as health_api


class _FakeAsyncChunkStream:
    """Async iterable simulating OpenAI/Grok SSE chunks with optional close/mid-stream failure."""

    def __init__(self, chunks, fail_after_yield: bool = False):
        self._chunks = list(chunks)
        self._fail_after_yield = fail_after_yield
        self.closed = False

    def __aiter__(self):
        return self._gen()

    async def _gen(self):
        for chunk in self._chunks:
            yield chunk
        if self._fail_after_yield:
            raise ConnectionError("Simulated mid-stream connection drop")

    async def close(self):
        self.closed = True


# -----------------------------------------------------------------------------
# 1. LLM Streaming & Event-Loop Semaphore Fixes
# -----------------------------------------------------------------------------

def test_llm_streaming_handles_empty_choices_missing_delta_and_semaphore_across_loops():
    svc = LLMService(provider="fallback")
    svc.provider = "grok"

    chunks = [
        SimpleNamespace(choices=[]),  # keepalive / usage chunk with empty choices
        SimpleNamespace(choices=[SimpleNamespace(delta=None)]),  # missing delta
        SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content=None))]),  # None content
        SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content="Check-in "))]),
        SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content="is 2:00 PM."))]),
        SimpleNamespace(choices=[]),
    ]

    async def _create(**_kwargs):
        return _FakeAsyncChunkStream(chunks)

    svc.client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=_create)))

    async def _collect():
        out = []
        async for tok in svc.generate_stream("What is check-in?"):
            out.append(tok)
        return "".join(out)

    # Execute on two separate asyncio.run() event loops to verify Semaphore lifecycle
    r1 = asyncio.run(_collect())
    r2 = asyncio.run(_collect())
    assert r1 == "Check-in is 2:00 PM."
    assert r2 == "Check-in is 2:00 PM."


def test_llm_streaming_prestream_fallback_vs_midstream_no_fallback_corruption():
    svc = LLMService(provider="fallback")
    svc.provider = "grok"

    # Case A: Pre-stream error (before yielding any token) -> falls back cleanly
    async def _fail_immediately(**_kwargs):
        raise TimeoutError("Provider unreachable before stream start")

    svc.client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=_fail_immediately)))

    async def _run_prestream():
        return "".join([t async for t in svc.generate_stream("[HOTEL OFFICIAL CONTEXT]\nCheck-in 2 PM\n[GUEST INQUIRY]\nhi")])

    fallback_out = asyncio.run(_run_prestream())
    assert "Fallback Assistant" not in fallback_out
    assert "Front Desk Phone" in fallback_out

    # Case B: Mid-stream failure AFTER yielding partial tokens -> raises LLMStreamInterruptedError, NEVER appends fallback
    partial_chunks = [
        SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content="Standard "))]),
        SimpleNamespace(choices=[SimpleNamespace(delta=SimpleNamespace(content="check-in "))]),
    ]
    fake_stream = _FakeAsyncChunkStream(partial_chunks, fail_after_yield=True)

    async def _fail_midstream(**_kwargs):
        return fake_stream

    svc.client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=_fail_midstream)))

    async def _run_midstream():
        tokens = []
        with pytest.raises(LLMStreamInterruptedError):
            async for tok in svc.generate_stream("[HOTEL OFFICIAL CONTEXT]\nCheck-in 2 PM\n[GUEST INQUIRY]\nhi"):
                tokens.append(tok)
        return "".join(tokens)

    partial = asyncio.run(_run_midstream())
    assert partial == "Standard check-in "
    assert "Front Desk Phone" not in partial
    assert fake_stream.closed is True


# -----------------------------------------------------------------------------
# 2. Chat Session Deduplication, X-RateLimit Headers & Interrupted Stream History
# -----------------------------------------------------------------------------

def test_chat_stream_creates_single_session_and_preserves_rate_limit_headers():
    get_rate_limiter().reset()
    db = get_database_manager()
    with db.connection(write=True) as conn:
        before_count = conn.execute("SELECT COUNT(*) FROM chat_sessions").fetchone()[0]

    with TestClient(app) as client:
        with client.stream(
            "POST",
            "/api/chat/stream",
            json={"message": "What are the check-in and check-out times?", "session_id": None},
        ) as resp:
            assert resp.status_code == 200
            assert "X-RateLimit-Limit" in resp.headers
            assert "X-RateLimit-Remaining" in resp.headers

            events = []
            for line in resp.iter_lines():
                if line.startswith("data: ") and line != "data: [DONE]":
                    events.append(json.loads(line[6:]))

        meta_events = [e for e in events if e.get("type") == "meta"]
        done_events = [e for e in events if e.get("type") == "done"]
        assert len(meta_events) == 1
        assert len(done_events) == 1
        sid = meta_events[0]["session_id"]
        assert done_events[0]["session_id"] == sid

        with db.connection(write=False) as conn:
            after_count = conn.execute("SELECT COUNT(*) FROM chat_sessions").fetchone()[0]
            msg_count = conn.execute(
                "SELECT COUNT(*) FROM chat_messages WHERE session_id = ?", (sid,)
            ).fetchone()[0]

        assert after_count == before_count + 1
        assert msg_count == 2  # 1 user + 1 assistant, zero duplicate session rows


def test_chat_stream_interrupted_does_not_corrupt_history(monkeypatch):
    get_rate_limiter().reset()
    sid = "interrupted_stream_sess_01"
    with TestClient(app) as client:
        from app.api.chat import get_chat_service
        chat_svc = get_chat_service()

        async def _broken_stream(_request, _sources):
            yield "Partial answer start "
            raise LLMStreamInterruptedError("Simulated mid-stream provider timeout")

        monkeypatch.setattr(chat_svc.rag_pipeline, "execute_stream_with_sources", _broken_stream)

        with client.stream(
            "POST",
            "/api/chat/stream",
            json={"message": "Tell me about Deluxe Rooms", "session_id": sid},
        ) as resp:
            assert resp.status_code == 200
            raw = "".join(resp.iter_text())
            assert '"type": "token"' in raw
            assert '"type": "error"' in raw
            assert '"partial": true' in raw
            assert "data: [DONE]" in raw
            assert "Front Desk Phone" not in raw

        # Ensure broken partial turn was NOT written into chat_messages
        hist = client.get(f"/api/chat/history/{sid}")
        assert hist.status_code == 200
        assert hist.json() == []


# -----------------------------------------------------------------------------
# 3. TF-IDF Incremental Drift, Restart Consistency & Safe Rebuild Tests
# -----------------------------------------------------------------------------

def test_incremental_tfidf_rebuild_restart_and_safe_replace():
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        emb1 = FastLocalEmbedding(max_features=128)
        store = TheGrandoraVectorStore(embedding_model=emb1, storage_dir=tmp)

        batch1 = [
            Document(
                page_content="Standard check-in time is 2:00 PM and check-out is 11:00 AM.",
                metadata={"source": "kb.pdf", "page_number": 1, "chunk_id": "b1_1"},
            ),
            Document(
                page_content="Complimentary high-speed Wi-Fi is available across all guest suites.",
                metadata={"source": "kb.pdf", "page_number": 2, "chunk_id": "b1_2"},
            ),
        ]
        assert store.add_documents(batch1) == 2

        # Incrementally ingest new vocabulary ("solarium", "heliotherapy", "ayurveda")
        batch2 = [
            Document(
                page_content="The rooftop Solarium offers Heliotherapy & Ayurveda wellness sessions from 6 AM.",
                metadata={"source": "spa.pdf", "page_number": 1, "chunk_id": "b2_1"},
            ),
        ]
        assert store.add_documents(batch2) == 1
        assert store.count() == 3

        query = "Where can I book Solarium Heliotherapy Ayurveda sessions?"
        res_before_restart = store.similarity_search(query, k=3, score_threshold=0.0)
        assert res_before_restart[0][0].metadata["chunk_id"] == "b2_1"
        score_before = res_before_restart[0][1]

        # Simulate process restart with a brand-new embedding + store instance loading from disk
        emb2 = FastLocalEmbedding(max_features=128)
        reloaded_store = TheGrandoraVectorStore(embedding_model=emb2, storage_dir=tmp)
        assert reloaded_store.count() == 3
        assert reloaded_store.is_ready() is True

        res_after_restart = reloaded_store.similarity_search(query, k=3, score_threshold=0.0)
        assert res_after_restart[0][0].metadata["chunk_id"] == "b2_1"
        assert pytest.approx(res_after_restart[0][1], abs=1e-5) == score_before

        # Verify replace_all preserves working index if embedding raises midway
        bad_emb = MagicMock()
        bad_emb.dimension = 128
        bad_emb.embed_documents.side_effect = RuntimeError("Embedding provider failure")
        reloaded_store.embedding_model = bad_emb

        with pytest.raises(RuntimeError):
            reloaded_store.replace_all([
                Document(page_content="New replacement chunk", metadata={"chunk_id": "new_1"})
            ])

        assert reloaded_store.count() == 3
        assert reloaded_store.metadata_file.exists()
        assert reloaded_store.embeddings_file.exists()


def test_vector_store_rejects_corrupted_store_info_metadata():
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        emb = FastLocalEmbedding(max_features=64)
        store = TheGrandoraVectorStore(embedding_model=emb, storage_dir=tmp)
        store.add_documents([
            Document(page_content="Grandora Hotel Executive Suite details", metadata={"chunk_id": "c1"})
        ])
        assert store.is_ready() is True

        # Tamper store_info.json chunk_count
        store.info_file.write_text(json.dumps({
            "chunk_count": 999,
            "embedding_model": "FastLocalEmbedding",
            "dimension": 64,
        }), encoding="utf-8")

        reloaded = TheGrandoraVectorStore(embedding_model=FastLocalEmbedding(max_features=64), storage_dir=tmp)
        assert reloaded.count() == 0
        assert reloaded.is_ready() is False


# -----------------------------------------------------------------------------
# 4. Knowledge Base Filtering (.gitkeep excluded) & Readiness Status Checks
# -----------------------------------------------------------------------------

def test_health_excludes_gitkeep_and_reflects_vector_readiness(monkeypatch):
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        docs_dir = tmp / "docs"
        vs_dir = tmp / "vs"
        docs_dir.mkdir()
        vs_dir.mkdir()

        # Unsupported / hidden files alongside 1 valid txt doc
        (docs_dir / ".gitkeep").write_text("", encoding="utf-8")
        (docs_dir / "notes.tmp").write_text("ignore me", encoding="utf-8")
        (docs_dir / "hotel_facts.txt").write_text("Check-in is at 2:00 PM at The Grandora Hotel.", encoding="utf-8")

        monkeypatch.setenv("DOCUMENTS_DIR", str(docs_dir))
        get_settings.cache_clear()

        emb = FastLocalEmbedding(max_features=64)
        store = TheGrandoraVectorStore(embedding_model=emb, storage_dir=vs_dir)
        old_store = health_api._vector_store

        try:
            with TestClient(app) as client:
                # Override after TestClient lifespan wires default store
                health_api.set_health_vector_store(store)

                # Manually force store.documents without embeddings -> /ready must report 503
                store.documents = [Document(page_content="Orphan doc", metadata={"chunk_id": "x1"})]
                store.embeddings = None
                assert store.is_ready() is False
                not_ready = client.get("/api/ready")
                assert not_ready.status_code == 503

                # Ingest properly -> 1 supported document (excluding .gitkeep and notes.tmp)
                ks = KnowledgeService(store)
                ingest_res = ks.ingest_all_documents()
                assert ingest_res.status == "success"
                assert ingest_res.total_chunks_created >= 1

                h = client.get("/api/health")
                assert h.status_code == 200
                assert h.json()["total_documents"] == 1
                assert h.json()["vector_store_loaded"] is True

                # Unauthenticated /api/health/knowledge must be rejected (401)
                unauth_diag = client.get("/api/health/knowledge")
                assert unauth_diag.status_code == 401

                import os
                import jwt as pyjwt
                from datetime import datetime, timedelta, timezone
                admin_token = pyjwt.encode(
                    {
                        "sub": "diag-admin-1",
                        "aud": get_settings().SUPABASE_JWT_AUDIENCE,
                        "iss": get_settings().SUPABASE_JWT_ISSUER or "https://example.supabase.co/auth/v1",
                        "exp": datetime.now(timezone.utc) + timedelta(minutes=10),
                        "app_metadata": {"role": "admin"},
                    },
                    os.environ["SUPABASE_JWT_SECRET"],
                    algorithm="HS256",
                )
                diag = client.get("/api/health/knowledge", headers={"Authorization": f"Bearer {admin_token}"})
                assert diag.status_code == 200
                assert diag.json()["documents_found"] == 1
                assert diag.json()["file_names"] == ["hotel_facts.txt"]
                assert diag.json()["vector_store_active"] is True

                ready = client.get("/api/ready")
                assert ready.status_code == 200
                assert ready.json()["ready"] is True
        finally:
            health_api.set_health_vector_store(old_store)
            get_settings.cache_clear()


def test_rag_pipeline_does_not_cache_transient_fallback_and_labels_model():
    from app.models.chat_models import ChatRequest
    from app.rag.rag_pipeline import RAGPipeline
    from app.rag.retriever import SourceChunk

    mock_retriever = MagicMock()
    mock_retriever.settings = SimpleNamespace(TOP_K=4)
    mock_retriever.get_relevant_chunks.return_value = [
        SourceChunk(
            chunk_id="kb-c1",
            document_name="The_Grandora_Hotel_Knowledge_Base.pdf",
            page_number=6,
            content="Standard check-in is 2:00 PM.",
            score=0.9,
        )
    ]

    llm = LLMService(provider="fallback")
    llm.provider = "gemini"
    llm._active_model_name = "Google Gemini (gemini-flash-latest)"
    fallback_body = llm._generate_safe_fallback("[HOTEL OFFICIAL CONTEXT]\nStandard check-in is 2:00 PM.\n[GUEST INQUIRY]\nCheck-in?")

    calls = {"n": 0}

    async def _gen(prompt: str, system_instruction: str = "") -> str:
        calls["n"] += 1
        if calls["n"] == 1:
            return fallback_body
        return "Standard check-in is 2:00 PM at The Grandora Hotel."

    llm.generate = _gen  # type: ignore[method-assign]
    pipe = RAGPipeline(retriever=mock_retriever, llm_service=llm)

    res1 = asyncio.run(pipe.execute(ChatRequest(message="Check-in?")))
    assert "[fallback]" in res1.model_used
    assert "temporarily unavailable" in res1.message

    # Second identical call must NOT hit cached fallback and instead recover with live output
    res2 = asyncio.run(pipe.execute(ChatRequest(message="Check-in?")))
    assert calls["n"] == 2
    assert res2.model_used == "Google Gemini (gemini-flash-latest)"
    assert "Standard check-in is 2:00 PM" in res2.message
