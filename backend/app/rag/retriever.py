"""
Retriever layer for The Grandora Hotel.
Retrieves, filters, deduplicates, and formats relevant knowledge base passages.
"""

from typing import List, Optional
from app.rag.vector_store import TheGrandoraVectorStore
from app.models.chat_models import SourceChunk
from app.core.config import get_settings
from app.core.logging_config import logger


class TheGrandoraRetriever:
    """Retrieves relevant document excerpts for guest inquiries."""

    def __init__(self, vector_store: TheGrandoraVectorStore):
        self.vector_store = vector_store
        self.settings = get_settings()

    def get_relevant_chunks(
        self,
        query: str,
        top_k: Optional[int] = None,
        score_threshold: Optional[float] = None
    ) -> List[SourceChunk]:
        """
        Retrieves top relevant chunks from vector store.
        Filters out low-confidence results and converts them to SourceChunk models.
        """
        k = top_k if top_k is not None else self.settings.TOP_K
        threshold = score_threshold if score_threshold is not None else self.settings.SIMILARITY_THRESHOLD

        logger.info(f"Retrieving top {k} chunks for query: '{query[:60]}...' (threshold={threshold})")
        search_results = self.vector_store.similarity_search(query=query, k=k, score_threshold=threshold)

        source_chunks: List[SourceChunk] = []
        seen_texts = set()

        for doc, score in search_results:
            # Deduplicate nearly identical chunks
            snippet = doc.page_content.strip()[:100]
            if snippet in seen_texts:
                continue
            seen_texts.add(snippet)

            chunk_id = doc.metadata.get("chunk_id", f"chunk_{len(source_chunks)+1}")
            doc_name = doc.metadata.get("source", "The Grandora Hotel Knowledge Base")
            page_num = doc.metadata.get("page_number")

            source_chunks.append(
                SourceChunk(
                    chunk_id=chunk_id,
                    document_name=doc_name,
                    page_number=page_num,
                    content=doc.page_content,
                    score=round(float(score), 4),
                    metadata=doc.metadata
                )
            )

        logger.info(f"Retriever returned {len(source_chunks)} relevant source chunks.")
        return source_chunks
