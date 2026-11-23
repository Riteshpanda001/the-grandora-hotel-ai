"""
Health check and diagnostic endpoints for monitoring and orchestrators.
"""

from fastapi import APIRouter, Depends
from app.models.chat_models import HealthResponse
from app.core.config import get_settings
from app.rag.vector_store import TheGrandoraVectorStore
from app.services.knowledge_service import KnowledgeService

router = APIRouter(tags=["Health & Diagnostics"])

# Shared vector store reference will be set in main.py
_vector_store: TheGrandoraVectorStore = None


def set_health_vector_store(store: TheGrandoraVectorStore):
    global _vector_store
    _vector_store = store


def get_vector_store() -> TheGrandoraVectorStore:
    global _vector_store
    if _vector_store is None:
        _vector_store = TheGrandoraVectorStore()
    return _vector_store


@router.get("/health", response_model=HealthResponse)
async def get_health():
    """Returns general service health and vector index readiness."""
    settings = get_settings()
    store = get_vector_store()
    chunk_count = store.count()

    docs_dir = settings.RESOLVED_DOCUMENTS_DIR
    doc_count = len([f for f in docs_dir.iterdir() if f.is_file()]) if docs_dir.exists() else 0

    return HealthResponse(
        status="healthy" if chunk_count > 0 else "degraded_index_empty",
        service=settings.PROJECT_NAME,
        version=settings.PROJECT_VERSION,
        vector_store_loaded=chunk_count > 0,
        total_documents=doc_count,
        total_chunks=chunk_count,
        embedding_provider=settings.EMBEDDING_PROVIDER,
        llm_provider=settings.LLM_PROVIDER
    )


@router.get("/health/knowledge")
async def get_knowledge_diagnostics():
    """Returns detailed knowledge base filesystem and index statistics."""
    store = get_vector_store()
    service = KnowledgeService(store)
    return service.get_status()
