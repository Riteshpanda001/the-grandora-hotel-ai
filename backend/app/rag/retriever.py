"""
Retriever layer for The Grandora Hotel.
Combines cosine vector similarity with lightweight lexical overlap scoring
to improve recall on hotel-specific terms (rates, room categories, timings, contacts).
"""

import re
from typing import List, Optional, Tuple
from app.rag.document_loader import Document
from app.rag.vector_store import TheGrandoraVectorStore
from app.models.chat_models import SourceChunk
from app.core.config import get_settings
from app.core.logging_config import logger


_STOPWORDS = {
    "the", "is", "at", "which", "on", "a", "an", "and", "or", "in", "to",
    "for", "of", "with", "what", "when", "where", "how", "why", "do", "does", "did",
    "you", "are", "was", "were", "be", "been", "can", "could", "would", "should",
    "i", "me", "my", "we", "our", "it", "its", "they", "them", "their", "these", "those",
    "have", "has", "had", "any", "all", "from", "into", "more", "only",
    "hotel", "grandora", "please", "tell", "about", "there", "here", "this", "that",
}


class TheGrandoraRetriever:
    """Retrieves, re-ranks, and deduplicates relevant document excerpts for guest inquiries."""

    def __init__(self, vector_store: TheGrandoraVectorStore):
        self.vector_store = vector_store
        self.settings = get_settings()

    @staticmethod
    def _normalize_token(token: str) -> str:
        if len(token) > 4 and token.endswith("s") and not token.endswith("ss"):
            return token[:-1]
        return token

    @classmethod
    def _tokenize(cls, text: str) -> set[str]:
        tokens = {
            cls._normalize_token(tok)
            for tok in re.findall(r"[a-z0-9]{2,}", text.lower())
        }
        return tokens - _STOPWORDS

    def get_relevant_chunks(
        self,
        query: str,
        top_k: Optional[int] = None,
        score_threshold: Optional[float] = None,
    ) -> List[SourceChunk]:
        """
        Retrieves top relevant chunks from vector store, applies lightweight keyword overlap
        re-ranking, deduplicates overlapping excerpts, and filters by threshold.
        """
        k = top_k if top_k is not None else self.settings.TOP_K
        threshold = score_threshold if score_threshold is not None else self.settings.SIMILARITY_THRESHOLD

        query_tokens = self._tokenize(query)
        search_query = " ".join(sorted(query_tokens)) if query_tokens else query

        candidate_k = max(k * 16, 64)
        logger.info(f"Retrieving top {k} chunks for query (threshold={threshold})")
        raw_results = self.vector_store.similarity_search(query=search_query, k=candidate_k, score_threshold=0.0)
        if not raw_results:
            return []

        reranked: List[Tuple[Document, float]] = []

        for doc, vec_score in raw_results:
            doc_tokens = self._tokenize(doc.page_content)
            if query_tokens:
                overlap = len(query_tokens & doc_tokens) / max(1, len(query_tokens))
                if overlap == 0.0:
                    # Dampen chunks lacking any meaningful domain keyword match
                    combined = 0.45 * float(vec_score)
                else:
                    combined = min(1.0, (0.65 * float(vec_score)) + (0.35 * overlap))
            else:
                combined = float(vec_score)

            if combined >= threshold:
                reranked.append((doc, combined))

        reranked.sort(key=lambda pair: pair[1], reverse=True)

        source_chunks: List[SourceChunk] = []
        seen_texts = set()

        for doc, score in reranked:
            snippet = " ".join(doc.page_content.strip().split())[:120]
            if snippet in seen_texts:
                continue
            seen_texts.add(snippet)

            chunk_id = doc.metadata.get("chunk_id", f"chunk_{len(source_chunks) + 1}")
            doc_name = doc.metadata.get("source", "The Grandora Hotel Knowledge Base")
            page_num = doc.metadata.get("page_number")

            source_chunks.append(
                SourceChunk(
                    chunk_id=chunk_id,
                    document_name=doc_name,
                    page_number=page_num,
                    content=doc.page_content,
                    score=round(float(score), 4),
                    metadata=doc.metadata,
                )
            )
            if len(source_chunks) >= k:
                break

        logger.info(f"Retriever returned {len(source_chunks)} relevant source chunks.")
        return source_chunks
