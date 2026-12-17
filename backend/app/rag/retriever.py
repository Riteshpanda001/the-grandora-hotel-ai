"""
Retriever layer for The Grandora Hotel.
Combines cosine vector similarity with lightweight lexical overlap scoring
to improve recall on hotel-specific terms (rates, room categories, timings, contacts).
"""

import difflib
import re
from typing import Dict, List, Optional, Tuple
from app.rag.document_loader import Document
from app.rag.vector_store import TheGrandoraVectorStore
from app.rag.prompt_template import is_secret_extraction_or_jailbreak
from app.rag.multilingual import contains_indic_script, normalize_query_for_retrieval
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
    # Common Romanized Hindi / Odia functional connectors (avoids diluting keyword overlap)
    "ka", "ke", "ki", "ko", "kya", "hai", "hain", "aur", "au", "ebam", "se", "mein",
    "par", "ra", "re", "pain", "kete", "kebe", "keun", "achhi", "thila", "kitna",
    "kitni", "kitne", "kaise", "kahan", "kab", "karne", "karein", "pehle", "ek", "kuch",
    "bhi", "nahi", "haan",
}

_GENERIC_DOMAIN_TOKENS = {
    "price", "rate", "timing", "charge", "fee", "cost", "available", "availability",
    "offer", "provide", "rule", "policy", "detail", "hour", "stay", "room", "service",
    "option", "list", "information", "facility", "amenity",
}

_QUERY_TOKEN_ALIASES = {
    "pickup": "pick",
    "tarff": "rate",
    "tariff": "rate",
    "tariffs": "rate",
    "price": "rate",
    "prices": "rate",
    "bhada": "rate",
    "samaya": "timing",
    "size": "sq",
    "capacity": "guest",
    "timeline": "day",
    "timline": "day",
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
        normalized_text = normalize_query_for_retrieval(text) if contains_indic_script(text) else text
        tokens: set[str] = set()
        for raw_tok in re.findall(r"[a-z0-9]{2,}", normalized_text.lower()):
            if raw_tok in _STOPWORDS:
                continue
            norm = cls._normalize_token(raw_tok)
            if norm in _STOPWORDS:
                continue
            tokens.add(_QUERY_TOKEN_ALIASES.get(raw_tok, _QUERY_TOKEN_ALIASES.get(norm, norm)))
        return tokens

    def _get_corpus_vocab(self) -> set[str]:
        vocab: set[str] = set()
        for doc in getattr(self.vector_store, "documents", []):
            vocab.update(self._tokenize(doc.page_content))
        return vocab

    def _correct_query_tokens(self, query_tokens: set[str], corpus_vocab: set[str]) -> set[str]:
        """Applies conservative typo correction (>= 4 chars, matching initial letter) against KB vocabulary."""
        if not query_tokens or not corpus_vocab:
            return query_tokens
        candidates = [w for w in corpus_vocab if len(w) >= 4]
        corrected: set[str] = set()
        for tok in query_tokens:
            if tok in corpus_vocab or len(tok) < 4:
                corrected.add(tok)
                continue
            same_initial = [w for w in candidates if w[0] == tok[0]]
            matches = difflib.get_close_matches(tok, same_initial, n=1, cutoff=0.80)
            corrected.add(matches[0] if matches else tok)
        return corrected

    @classmethod
    def _extract_subqueries(cls, query: str) -> List[str]:
        """Splits compound multi-topic questions into meaningful sub-clauses when applicable."""
        parts = [
            p.strip()
            for p in re.split(
                r"\s+(?:and|vs\.?|versus|aur|au|ebam)\s+|[,;?]+|(?<!\d)\.(?:\s+|$)",
                query,
                flags=re.IGNORECASE,
            )
            if p and p.strip()
        ]
        if len(parts) < 2:
            return []

        all_tokens = cls._tokenize(query)
        clause_tokens_list = [cls._tokenize(p) for p in parts]
        # Primary entity anchor: prefer non-generic terms from the main/trailing clause deterministically
        tail_tokens = clause_tokens_list[-1] if clause_tokens_list else set()
        ordered_candidates = list(dict.fromkeys(sorted(tail_tokens) + sorted(all_tokens)))
        entity_hints = [
            t
            for t in ordered_candidates
            if t not in _GENERIC_DOMAIN_TOKENS and not t.isdigit() and t not in {"published", "nightly", "standard"}
        ]
        meaningful: List[str] = []
        for toks, p in zip(clause_tokens_list, parts):
            if len(toks) >= 2:
                meaningful.append(p)
            elif len(toks) == 1 and entity_hints:
                anchor = sorted(toks | set(entity_hints[:3]))
                meaningful.append(" ".join(anchor))
        return meaningful if len(meaningful) >= 2 else []

    def _score_query(self, query: str, k: int, threshold: float) -> List[Tuple[Document, float]]:
        raw_tokens = self._tokenize(query)
        corpus_vocab = self._get_corpus_vocab()
        query_tokens = self._correct_query_tokens(raw_tokens, corpus_vocab)

        # If a query contains specific non-generic entity nouns that do not exist anywhere in KB, block false meta matches
        specific_tokens = {t for t in query_tokens if t not in _GENERIC_DOMAIN_TOKENS and not t.isdigit()}
        if specific_tokens and corpus_vocab and not (specific_tokens & corpus_vocab):
            return []

        search_query = " ".join(sorted(query_tokens)) if query_tokens else query
        candidate_k = max(k * 16, 64)
        raw_results = self.vector_store.similarity_search(query=search_query, k=candidate_k, score_threshold=0.0)
        if not raw_results:
            return []

        asks_meta = bool(query_tokens & {"pending", "confirmation", "rule", "gst", "register", "draft", "version"})
        reranked: List[Tuple[Document, float]] = []
        for doc, vec_score in raw_results:
            doc_tokens = self._tokenize(doc.page_content)
            if query_tokens:
                overlap = len(query_tokens & doc_tokens) / max(1, len(query_tokens))
                if overlap == 0.0:
                    combined = 0.45 * float(vec_score)
                else:
                    combined = min(1.0, (0.65 * float(vec_score)) + (0.35 * overlap))
            else:
                combined = float(vec_score)

            # Prefer primary authoritative sections (pages 3-9) over Page 2 rules / Page 10 register summary
            page_num = doc.metadata.get("page_number")
            if not asks_meta and page_num in (2, 10):
                combined *= 0.50

            if combined >= threshold:
                reranked.append((doc, combined))

        reranked.sort(key=lambda pair: pair[1], reverse=True)
        return reranked

    def get_relevant_chunks(
        self,
        query: str,
        top_k: Optional[int] = None,
        score_threshold: Optional[float] = None,
    ) -> List[SourceChunk]:
        """
        Retrieves top relevant chunks from vector store, applies lightweight keyword overlap
        re-ranking, deduplicates overlapping excerpts, supports multi-topic sub-clause coverage,
        and filters by threshold.
        """
        if is_secret_extraction_or_jailbreak(query):
            logger.info("Blocked secret-extraction / jailbreak query before vector retrieval.")
            return []

        search_text = normalize_query_for_retrieval(query)
        if search_text != query and is_secret_extraction_or_jailbreak(search_text):
            logger.info("Blocked normalized multilingual secret-extraction / jailbreak query before vector retrieval.")
            return []

        k = top_k if top_k is not None else self.settings.TOP_K
        threshold = score_threshold if score_threshold is not None else self.settings.SIMILARITY_THRESHOLD

        logger.info(f"Retrieving top {k} chunks for query (threshold={threshold})")
        primary_ranked = self._score_query(search_text, k=k, threshold=threshold)
        subqueries = self._extract_subqueries(search_text)

        # Preserve top matches across compound sub-questions (e.g., "check-in time and Deluxe Room rate")
        ordered_candidates: List[Tuple[Document, float]] = []
        seen_snips: set[str] = set()

        def _push_unique(doc: Document, score: float) -> None:
            snippet = " ".join(doc.page_content.strip().split())[:120]
            if snippet in seen_snips:
                return
            seen_snips.add(snippet)
            ordered_candidates.append((doc, score))

        if subqueries:
            sub_lists = [self._score_query(sq, k=k, threshold=threshold) for sq in subqueries[:4]]
            # Round-robin top 2 from each sub-query first so every clause gets representation inside top k
            max_depth = min(2, k)
            for depth in range(max_depth):
                for lst in sub_lists:
                    if depth < len(lst):
                        _push_unique(lst[depth][0], lst[depth][1])
            for doc, score in primary_ranked:
                _push_unique(doc, score)
            for lst in sub_lists:
                for doc, score in lst:
                    _push_unique(doc, score)
        else:
            for doc, score in primary_ranked:
                _push_unique(doc, score)

        source_chunks: List[SourceChunk] = []
        for doc, score in ordered_candidates[:k]:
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

        logger.info(f"Retriever returned {len(source_chunks)} relevant source chunks.")
        return source_chunks
