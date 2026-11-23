#!/usr/bin/env python
"""
CLI script to wipe and completely rebuild the vector store index.
Usage:
    python scripts/rebuild_vector_store.py
"""

import sys
from pathlib import Path

backend_dir = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(backend_dir))

from app.core.logging_config import setup_logging
from app.rag.vector_store import TheGrandoraVectorStore
from app.services.knowledge_service import KnowledgeService


def main():
    logger = setup_logging()
    logger.info("=" * 60)
    logger.info("Rebuilding The Grandora Hotel Vector Store Index")
    logger.info("=" * 60)

    try:
        vector_store = TheGrandoraVectorStore()
        knowledge_service = KnowledgeService(vector_store)

        result = knowledge_service.rebuild_vector_store()

        logger.info("-" * 60)
        logger.info(f"Rebuild Status: {result.status.upper()}")
        logger.info(f"Documents Ingested: {result.documents_processed}")
        logger.info(f"Vector Store Chunks: {result.total_chunks_created}")
        logger.info(f"Rebuild Elapsed: {result.elapsed_seconds}s")
        logger.info("-" * 60)
        logger.info("Vector store rebuilt successfully.")

    except Exception as e:
        logger.error(f"Rebuild failed: {e}", exc_info=True)
        sys.exit(1)


if __name__ == "__main__":
    main()
