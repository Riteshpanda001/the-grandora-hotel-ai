#!/usr/bin/env python
"""
CLI script to ingest documents from knowledge_base/documents/ into the vector store.
Usage:
    python scripts/ingest_documents.py
"""

import sys
from pathlib import Path

# Add backend directory to sys.path so app packages import cleanly
backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from app.core.logging_config import setup_logging
from app.rag.vector_store import TheGrandoraVectorStore
from app.services.knowledge_service import KnowledgeService


def main():
    logger = setup_logging()
    logger.info("=" * 60)
    logger.info("Starting The Grandora Hotel Document Ingestion Pipeline")
    logger.info("=" * 60)

    try:
        vector_store = TheGrandoraVectorStore()
        knowledge_service = KnowledgeService(vector_store)

        logger.info(f"Target documents directory: {knowledge_service.settings.RESOLVED_DOCUMENTS_DIR}")
        result = knowledge_service.ingest_all_documents()

        logger.info("-" * 60)
        logger.info(f"Ingestion Result: {result.status.upper()}")
        logger.info(f"Documents Processed: {result.documents_processed}")
        logger.info(f"Total Chunks Created: {result.total_chunks_created}")
        logger.info(f"Time Taken: {result.elapsed_seconds}s")
        logger.info("-" * 60)

        for detail in result.details:
            logger.info(f"  • {detail}")

        logger.info("=" * 60)
        logger.info("Ingestion completed successfully.")
        logger.info("=" * 60)

    except Exception as e:
        logger.error(f"Ingestion failed with error: {e}", exc_info=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
