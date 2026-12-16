"""
Health check, readiness probe, and knowledge base diagnostic endpoints.
"""

from pathlib import Path
from typing import Any, Dict, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, field_validator
from app.models.chat_models import HealthResponse
from app.core.auth import AuthenticatedUser, require_admin
from app.core.config import get_settings
from app.core.logging_config import logger
from app.core.security import verify_api_key
from app.db.database import get_database_manager
from app.rag.document_loader import DocumentLoader
from app.rag.retriever import TheGrandoraRetriever
from app.rag.vector_store import TheGrandoraVectorStore
from app.services.knowledge_service import KnowledgeService, ReindexInProgressError

router = APIRouter(tags=["Health & Diagnostics"])

# Shared vector store reference set in main.py lifespan
_vector_store: Optional[TheGrandoraVectorStore] = None


def set_health_vector_store(store: Optional[TheGrandoraVectorStore]) -> None:
    global _vector_store
    _vector_store = store


def get_vector_store() -> TheGrandoraVectorStore:
    global _vector_store
    if _vector_store is None:
        _vector_store = TheGrandoraVectorStore()
    return _vector_store


@router.get("/health", response_model=HealthResponse)
async def get_health():
    """Liveness & diagnostics endpoint reporting vector index status."""
    settings = get_settings()
    store = get_vector_store()
    chunk_count = store.count()
    vector_ready = store.is_ready()

    docs_dir = settings.RESOLVED_DOCUMENTS_DIR
    doc_count = (
        len(
            [
                f
                for f in docs_dir.iterdir()
                if f.is_file()
                and not f.name.startswith(".")
                and f.suffix.lower() in DocumentLoader.SUPPORTED_EXTENSIONS
            ]
        )
        if docs_dir.exists()
        else 0
    )

    return HealthResponse(
        status="healthy" if vector_ready else "degraded_index_empty",
        service=settings.PROJECT_NAME,
        version=settings.PROJECT_VERSION,
        vector_store_loaded=vector_ready,
        total_documents=doc_count,
        total_chunks=chunk_count,
        embedding_provider=None,
        llm_provider=None,
    )


@router.get("/ready")
async def get_readiness():
    """
    Readiness probe verifying SQLite database connectivity and active vector store.
    Returns HTTP 200 when ready to serve traffic, or HTTP 503 if dependencies fail.
    """
    db_ok = False
    schema_version = 0
    try:
        db = get_database_manager()
        with db.connection(write=False) as conn:
            conn.execute("SELECT 1").fetchone()
        schema_version = db.get_schema_version()
        db_ok = True
    except Exception:
        db_ok = False

    store = get_vector_store()
    vector_ok = store.is_ready()

    if not db_ok or not vector_ok:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "ready": False,
                "database_connected": db_ok,
                "vector_store_loaded": vector_ok,
            },
        )

    return {
        "ready": True,
        "database_connected": True,
        "schema_version": schema_version,
        "vector_store_loaded": True,
        "indexed_chunks": store.count(),
    }


class RetrievalDiagnosticRequest(BaseModel):
    """Validated query parameters for admin-only retrieval diagnostics."""

    query: str = Field(..., min_length=2, max_length=300)
    top_k: int = Field(4, ge=1, le=10)

    @field_validator("query")
    @classmethod
    def normalize_query(cls, value: str) -> str:
        clean = " ".join(value.split())
        if len(clean) < 2:
            raise ValueError("Diagnostic query must contain at least 2 non-whitespace characters.")
        return clean


@router.get("/health/knowledge")
async def get_knowledge_diagnostics(
    _api_key: str = Depends(verify_api_key),
    _admin: AuthenticatedUser = Depends(require_admin),
) -> Dict[str, Any]:
    """Returns knowledge base and index statistics strictly for authorized administrators."""
    store = get_vector_store()
    service = KnowledgeService(store)
    return service.get_status()


@router.post("/health/knowledge/reindex")
async def trigger_knowledge_reindex(
    _api_key: str = Depends(verify_api_key),
    admin: AuthenticatedUser = Depends(require_admin),
) -> Dict[str, Any]:
    """
    Triggers a controlled, non-destructive vector store rebuild (Admin only).
    Retains the previous working index if rebuilding fails and rejects concurrent rebuilds with HTTP 409.
    """
    store = get_vector_store()
    service = KnowledgeService(store)
    try:
        ingest_result = await run_in_threadpool(
            service.rebuild_vector_store,
            actor_id=admin.id,
            actor_role=admin.role,
            fail_on_conflict=True,
        )
    except ReindexInProgressError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        )
    except Exception as exc:
        logger.error(f"Admin knowledge rebuild failed safely: {type(exc).__name__}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Knowledge base rebuild failed safely; the previous working index was preserved.",
        )

    return {
        "ingest": ingest_result.model_dump(),
        "diagnostics": service.get_status(),
    }


@router.post("/health/knowledge/test-retrieval")
async def test_knowledge_retrieval(
    payload: RetrievalDiagnosticRequest,
    _api_key: str = Depends(verify_api_key),
    _admin: AuthenticatedUser = Depends(require_admin),
) -> Dict[str, Any]:
    """Executes a read-only retrieval diagnostic query against the vector store (Admin only)."""
    settings = get_settings()
    store = get_vector_store()
    retriever = TheGrandoraRetriever(store)
    chunks = await run_in_threadpool(
        retriever.get_relevant_chunks,
        query=payload.query,
        top_k=payload.top_k,
    )

    sanitized_results = [
        {
            "chunk_id": chunk.chunk_id,
            "document_name": Path(str(chunk.document_name or "Knowledge Base")).name,
            "page_number": chunk.page_number,
            "score": chunk.score,
            "excerpt": (
                chunk.content[:280].rstrip() + "..."
                if len(chunk.content) > 280
                else chunk.content
            ),
        }
        for chunk in chunks
    ]

    return {
        "query": payload.query,
        "top_k": payload.top_k,
        "similarity_threshold": settings.SIMILARITY_THRESHOLD,
        "vector_store_active": store.is_ready(),
        "results_count": len(sanitized_results),
        "results": sanitized_results,
    }
