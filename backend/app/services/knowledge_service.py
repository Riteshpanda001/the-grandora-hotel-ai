"""
Knowledge base ingestion, controlled reindexing, and vector store diagnostics service.
"""

import re
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, Any, List, Optional
from app.core.config import get_settings
from app.core.logging_config import logger
from app.db.audit_repo import get_audit_repository
from app.rag.document_loader import DocumentLoader
from app.rag.document_processor import DocumentProcessor
from app.rag.text_splitter import RecursiveCharacterTextSplitter
from app.rag.vector_store import TheGrandoraVectorStore
from app.models.chat_models import IngestResponse
from app.services.llm_service import get_llm_service


class ReindexInProgressError(RuntimeError):
    """Raised when an admin requests reindexing while a rebuild is already active."""


class KnowledgeService:
    """Manages document ingestion, chunking, diagnostics, and controlled thread-safe index rebuilding."""

    _ingest_lock = threading.Lock()
    _state_lock = threading.Lock()
    _is_reindexing: bool = False
    _last_error: Optional[Dict[str, str]] = None

    def __init__(self, vector_store: TheGrandoraVectorStore):
        self.settings = get_settings()
        self.vector_store = vector_store
        self.loader = DocumentLoader(self.settings.RESOLVED_DOCUMENTS_DIR)
        self.splitter = RecursiveCharacterTextSplitter(
            chunk_size=self.settings.CHUNK_SIZE,
            chunk_overlap=self.settings.CHUNK_OVERLAP,
        )

    @classmethod
    def is_reindexing(cls) -> bool:
        with cls._state_lock:
            return cls._is_reindexing

    @classmethod
    def get_last_error(cls) -> Optional[Dict[str, str]]:
        with cls._state_lock:
            return dict(cls._last_error) if cls._last_error else None

    @staticmethod
    def _sanitize_error_message(exc: Exception) -> str:
        """Strips filesystem paths and keeps a concise, safe diagnostic summary."""
        raw = str(exc) or type(exc).__name__
        sanitized = re.sub(r"[A-Za-z]:\\[^\s'\"]+|/(?:[^\s'\"]+/)*[^\s'\"]+", "[path]", raw)
        sanitized = " ".join(sanitized.split())
        if len(sanitized) > 180:
            sanitized = sanitized[:177] + "..."
        return f"{type(exc).__name__}: {sanitized}"

    def _execute_ingest(
        self,
        actor_id: Optional[str] = None,
        actor_role: str = "system",
    ) -> IngestResponse:
        with self._state_lock:
            KnowledgeService._is_reindexing = True

        try:
            start_time = time.perf_counter()
            docs_dir = self.settings.RESOLVED_DOCUMENTS_DIR
            logger.info(f"Starting controlled ingestion from '{docs_dir.name}'...")

            raw_docs = self.loader.load_directory(docs_dir)
            if not raw_docs:
                logger.warning("No documents found to ingest; preserving existing index if any.")
                return IngestResponse(
                    status="no_documents_found",
                    documents_processed=0,
                    total_chunks_created=0,
                    elapsed_seconds=0.0,
                    details=["No supported documents found in knowledge_base/documents."],
                )

            processed_docs = DocumentProcessor.process(raw_docs)
            chunks = self.splitter.split_documents(processed_docs)
            if not chunks:
                raise RuntimeError("Document splitting produced zero chunks; aborting index replacement.")

            # Safely rebuild index in-memory first; only replaces active index once embeddings succeed
            added_count = self.vector_store.replace_all(chunks)

            summary_lines = [
                f"Processed '{Path(str(doc.metadata.get('source', 'unknown'))).name}' (Page {doc.metadata.get('page_number', 1)})"
                for doc in raw_docs
            ]

            elapsed = round(time.perf_counter() - start_time, 2)
            logger.info(f"Ingestion completed: {len(raw_docs)} docs -> {added_count} chunks in {elapsed}s")

            with self._state_lock:
                KnowledgeService._last_error = None

            try:
                get_audit_repository().record(
                    event_type="KB_REINDEXED",
                    actor_id=actor_id,
                    actor_role=actor_role,
                    target_type="vector_store",
                    target_id="grandora_index",
                    details={"documents": len(raw_docs), "chunks": added_count, "elapsed_seconds": elapsed},
                )
            except Exception:
                pass

            return IngestResponse(
                status="success",
                documents_processed=len(raw_docs),
                total_chunks_created=added_count,
                elapsed_seconds=elapsed,
                details=summary_lines[:20],
            )
        except Exception as exc:
            safe_msg = self._sanitize_error_message(exc)
            with self._state_lock:
                KnowledgeService._last_error = {
                    "message": safe_msg,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                    "error_type": type(exc).__name__,
                }
            try:
                get_audit_repository().record(
                    event_type="KB_REINDEX_FAILED",
                    actor_id=actor_id,
                    actor_role=actor_role,
                    target_type="vector_store",
                    target_id="grandora_index",
                    details={"error_type": type(exc).__name__, "message": safe_msg},
                )
            except Exception:
                pass
            raise
        finally:
            with self._state_lock:
                KnowledgeService._is_reindexing = False

    def ingest_all_documents(self) -> IngestResponse:
        """
        Loads documents from knowledge_base/documents/, normalizes, deduplicates,
        chunks, embeds, and updates the vector store inside an ingestion lock.
        Preserves existing index if loading/chunking produces no valid documents.
        """
        with self._ingest_lock:
            return self._execute_ingest(actor_id=None, actor_role="system")

    def rebuild_vector_store(
        self,
        actor_id: Optional[str] = None,
        actor_role: str = "admin",
        fail_on_conflict: bool = False,
    ) -> IngestResponse:
        """Performs a clean controlled rebuild of the vector store."""
        logger.info("Rebuilding vector store cleanly...")
        if fail_on_conflict:
            acquired = self._ingest_lock.acquire(blocking=False)
            if not acquired:
                raise ReindexInProgressError(
                    "Knowledge base reindexing is already in progress. Please wait until it completes."
                )
            try:
                return self._execute_ingest(actor_id=actor_id, actor_role=actor_role)
            finally:
                self._ingest_lock.release()

        with self._ingest_lock:
            return self._execute_ingest(actor_id=actor_id, actor_role=actor_role)

    def _describe_embedding_config(self) -> Dict[str, Any]:
        emb_model = self.vector_store.embedding_model
        model_class = type(emb_model).__name__
        configured_provider = (self.settings.EMBEDDING_PROVIDER or "local").lower()

        if hasattr(emb_model, "model") and isinstance(getattr(emb_model, "model"), str):
            active_model = str(getattr(emb_model, "model"))
        elif model_class == "FastLocalEmbedding":
            active_model = f"TF-IDF Subword Vectorizer (dim={emb_model.dimension})"
        elif model_class == "SentenceTransformerEmbedding":
            active_model = self.settings.LOCAL_EMBEDDING_MODEL
        else:
            active_model = model_class

        return {
            "configured_provider": configured_provider,
            "active_model_class": model_class,
            "active_model": active_model,
            "dimension": int(emb_model.dimension),
            "fallback_active": model_class == "FastLocalEmbedding" and configured_provider not in ("fast", "tfidf", "local_fast"),
        }

    def _describe_llm_config(self) -> Dict[str, Any]:
        llm_svc = get_llm_service()
        configured_provider = (self.settings.LLM_PROVIDER or "gemini").lower()
        model_map = {
            "gemini": self.settings.GEMINI_MODEL,
            "grok": self.settings.GROK_MODEL,
            "xai": self.settings.GROK_MODEL,
            "openai": self.settings.OPENAI_MODEL,
        }
        configured_model = model_map.get(configured_provider, llm_svc.provider)
        key_configured = llm_svc.provider != "fallback"
        return {
            "configured_provider": configured_provider,
            "configured_model": configured_model,
            "active_provider": llm_svc.provider,
            "active_model": getattr(llm_svc, "_active_model_name", llm_svc.provider),
            "key_configured": key_configured,
            "connectivity_checked": False,
            "status_note": "Configuration verified; external LLM connectivity is not probed during diagnostics.",
        }

    def get_status(self) -> Dict[str, Any]:
        """Returns comprehensive knowledge base and RAG diagnostics without exposing OS paths or secrets."""
        docs_dir = self.settings.RESOLVED_DOCUMENTS_DIR
        file_entries: List[Path] = (
            sorted(
                (
                    f
                    for f in docs_dir.iterdir()
                    if f.is_file()
                    and not f.name.startswith(".")
                    and f.suffix.lower() in DocumentLoader.SUPPORTED_EXTENSIONS
                ),
                key=lambda p: p.name.lower(),
            )
            if docs_dir.exists()
            else []
        )
        file_list = [f.name for f in file_entries]

        store_info = self.vector_store.get_store_info()
        indexed_docs_map = self.vector_store.get_indexed_documents_summary()
        chunk_count = self.vector_store.count()
        vector_active = self.vector_store.is_ready()

        last_indexed_at = store_info.get("last_indexed_at")
        if not last_indexed_at:
            try:
                recent_audits = get_audit_repository().list_recent(limit=1, event_type="KB_REINDEXED")
                if recent_audits:
                    last_indexed_at = recent_audits[0].get("createdAt") or recent_audits[0].get("created_at")
            except Exception:
                pass

        sanitized_documents: List[Dict[str, Any]] = []
        seen_names = set()
        for f in file_entries:
            seen_names.add(f.name)
            idx_meta = indexed_docs_map.get(f.name)
            sanitized_documents.append(
                {
                    "filename": f.name,
                    "title": (idx_meta or {}).get("title") or f.stem,
                    "file_type": (idx_meta or {}).get("file_type") or f.suffix.lstrip("."),
                    "total_pages": (idx_meta or {}).get("total_pages"),
                    "indexed_chunks": int((idx_meta or {}).get("indexed_chunks") or 0),
                    "indexed": bool(idx_meta and idx_meta.get("indexed_chunks", 0) > 0),
                    "size_bytes": int(f.stat().st_size),
                }
            )
        for name, idx_meta in indexed_docs_map.items():
            if name not in seen_names:
                sanitized_documents.append(
                    {
                        "filename": name,
                        "title": idx_meta.get("title") or Path(name).stem,
                        "file_type": idx_meta.get("file_type") or "unknown",
                        "total_pages": idx_meta.get("total_pages"),
                        "indexed_chunks": int(idx_meta.get("indexed_chunks") or 0),
                        "indexed": True,
                        "size_bytes": None,
                    }
                )

        if vector_active and chunk_count > 0:
            readiness = "ready"
        elif len(file_list) == 0:
            readiness = "empty"
        else:
            readiness = "needs_indexing"

        reindexing_now = self.is_reindexing()

        return {
            # Legacy keys preserved for full backward compatibility
            "documents_directory": self.settings.DOCUMENTS_DIR,
            "documents_found": len(file_list),
            "file_names": file_list,
            "indexed_chunks_count": chunk_count,
            "chunk_size": self.settings.CHUNK_SIZE,
            "chunk_overlap": self.settings.CHUNK_OVERLAP,
            "vector_store_active": vector_active,
            # Enhanced Step 6C diagnostics (sanitized, no OS paths or secrets)
            "knowledge_readiness": readiness,
            "indexed_documents_count": len(indexed_docs_map),
            "supported_formats": sorted(DocumentLoader.SUPPORTED_EXTENSIONS),
            "documents": sanitized_documents,
            "vector_store": {
                "active": vector_active,
                "status": "ready" if vector_active else "empty_or_unloaded",
                "total_chunks": chunk_count,
                "dimension": store_info.get("dimension"),
                "metadata_consistent": store_info.get("metadata_consistent", False),
            },
            "embedding": self._describe_embedding_config(),
            "llm": self._describe_llm_config(),
            "retrieval": {
                "top_k": self.settings.TOP_K,
                "similarity_threshold": self.settings.SIMILARITY_THRESHOLD,
                "chunk_size": self.settings.CHUNK_SIZE,
                "chunk_overlap": self.settings.CHUNK_OVERLAP,
                "ranking_strategy": "hybrid_cosine_and_keyword_overlap",
            },
            "indexing": {
                "in_progress": reindexing_now,
                "status": "indexing" if reindexing_now else ("ready" if vector_active else "idle"),
                "last_indexed_at": last_indexed_at,
                "last_error": self.get_last_error(),
            },
        }
