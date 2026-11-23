"""
Knowledge base ingestion, management, and vector store rebuilding service.
"""

import time
import shutil
from pathlib import Path
from typing import Dict, Any, List
from app.core.config import get_settings
from app.core.logging_config import logger
from app.rag.document_loader import DocumentLoader
from app.rag.document_processor import DocumentProcessor
from app.rag.text_splitter import RecursiveCharacterTextSplitter
from app.rag.vector_store import TheGrandoraVectorStore
from app.models.chat_models import IngestResponse


class KnowledgeService:
    """Manages document ingestion, chunking, and index maintenance."""

    def __init__(self, vector_store: TheGrandoraVectorStore):
        self.settings = get_settings()
        self.vector_store = vector_store
        self.loader = DocumentLoader(self.settings.RESOLVED_DOCUMENTS_DIR)
        self.splitter = RecursiveCharacterTextSplitter(
            chunk_size=self.settings.CHUNK_SIZE,
            chunk_overlap=self.settings.CHUNK_OVERLAP
        )

    def ingest_all_documents(self) -> IngestResponse:
        """
        Loads all documents from knowledge_base/documents/, cleans,
        splits into chunks, embeds, and updates the vector store.
        """
        start_time = time.perf_counter()
        docs_dir = self.settings.RESOLVED_DOCUMENTS_DIR
        processed_dir = self.settings.RESOLVED_PROCESSED_DIR

        logger.info(f"Starting ingestion from '{docs_dir}'...")

        # 1. Load documents
        raw_docs = self.loader.load_directory(docs_dir)
        if not raw_docs:
            logger.warning(f"No documents found to ingest in {docs_dir}")
            return IngestResponse(
                status="no_documents_found",
                documents_processed=0,
                total_chunks_created=0,
                elapsed_seconds=0.0,
                details=[f"No supported documents found in {docs_dir}"]
            )

        # 2. Clean and enrich
        processed_docs = DocumentProcessor.process(raw_docs)

        # 3. Split into chunks
        chunks = self.splitter.split_documents(processed_docs)

        # 4. Clear and add to vector store
        self.vector_store.clear()
        added_count = self.vector_store.add_documents(chunks)

        # 5. Backup / log processed document records
        summary_lines = []
        for doc in raw_docs:
            source = doc.metadata.get("source", "unknown")
            pages = doc.metadata.get("page_number", 1)
            summary_lines.append(f"Processed '{source}' (Page {pages})")

        elapsed = round(time.perf_counter() - start_time, 2)
        logger.info(f"Ingestion completed: {len(raw_docs)} docs -> {added_count} chunks in {elapsed}s")

        return IngestResponse(
            status="success",
            documents_processed=len(raw_docs),
            total_chunks_created=added_count,
            elapsed_seconds=elapsed,
            details=summary_lines[:20]
        )

    def rebuild_vector_store(self) -> IngestResponse:
        """Forces a clean rebuild of the vector store from scratch."""
        logger.info("Rebuilding vector store from scratch...")
        self.vector_store.clear()
        return self.ingest_all_documents()

    def get_status(self) -> Dict[str, Any]:
        """Returns knowledge base and vector store diagnostics."""
        docs_dir = self.settings.RESOLVED_DOCUMENTS_DIR
        file_list = [f.name for f in docs_dir.iterdir() if f.is_file()] if docs_dir.exists() else []

        return {
            "documents_directory": str(docs_dir),
            "documents_found": len(file_list),
            "file_names": file_list,
            "indexed_chunks_count": self.vector_store.count(),
            "chunk_size": self.settings.CHUNK_SIZE,
            "chunk_overlap": self.settings.CHUNK_OVERLAP,
            "vector_store_active": self.vector_store.count() > 0,
        }
