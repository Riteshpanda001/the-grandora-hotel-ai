"""
End-to-End RAG Pipeline orchestration for The Grandora Hotel.
Coordinates retrieval, bounded public FAQ caching, prompt assembly,
LLM execution, citation binding, and hallucination guardrails.
"""

import threading
import time
from collections import OrderedDict
from typing import AsyncGenerator, Any, Dict, Tuple

from app.rag.retriever import TheGrandoraRetriever
from app.rag.multilingual import MULTILINGUAL_FOLLOWUP_CUES, normalize_query_for_retrieval
from app.rag.prompt_template import (
    build_concierge_prompt,
    CONCIERGE_SYSTEM_PROMPT,
    PROMPT_INJECTION_REFUSAL_RESPONSE,
    UNAVAILABLE_INFO_RESPONSE,
    is_secret_extraction_or_jailbreak,
)
from app.models.chat_models import ChatRequest, ChatResponse, SourceChunk
from app.utils.response_formatter import clean_concierge_response
from app.core.logging_config import logger


class _BoundedTTLCache:
    """Thread-safe bounded LRU/TTL cache for unpersonalized KB responses only."""

    def __init__(self, max_entries: int = 128, ttl_seconds: int = 300):
        self.max_entries = max_entries
        self.ttl_seconds = ttl_seconds
        self._store: OrderedDict[Tuple[str, int, str, str], Tuple[float, Dict[str, Any]]] = OrderedDict()
        self._lock = threading.Lock()

    def get(self, key: Tuple[str, int, str, str]) -> Any:
        now = time.monotonic()
        with self._lock:
            item = self._store.get(key)
            if not item:
                return None
            expires_at, value = item
            if now > expires_at:
                self._store.pop(key, None)
                return None
            self._store.move_to_end(key)
            return value

    def set(self, key: Tuple[str, int, str, str], value: Dict[str, Any]) -> None:
        now = time.monotonic()
        with self._lock:
            self._store[key] = (now + self.ttl_seconds, value)
            self._store.move_to_end(key)
            while len(self._store) > self.max_entries:
                self._store.popitem(last=False)


_ATTRIBUTE_FOLLOWUP_PREDICATES = {
    "rate", "price", "prices", "tariff", "tariffs", "cost", "fee", "fees",
    "charge", "charges", "nightly", "night", "nights", "gst", "tax", "taxes",
    "timing", "timings", "time", "hours", "hour", "rule", "rules", "policy",
    "policies", "detail", "details", "stay", "stays", "published", "indicative",
    "exclude", "excluded", "excluding", "include", "included", "including",
    "available", "availability", "provide", "offer", "many", "much", "per",
    "often", "long", "much", "tell",
}

_PRIMARY_TOPIC_ENTITIES = {
    "deluxe", "premium", "executive", "luxury", "family",
    "banquet", "conference", "pool", "swimming", "laundry",
    "pet", "parking", "fitness", "dining", "restaurant", "aurelia",
    "airport", "station", "check", "cancellation", "refund", "extra",
}

_ROOM_ENTITY_TOKENS = {"deluxe", "premium", "executive", "luxury", "family"}


class RAGPipeline:
    """Coordinates retrieval and generation into a unified, grounded workflow."""

    def __init__(self, retriever: TheGrandoraRetriever, llm_service: Any):
        self.retriever = retriever
        self.llm_service = llm_service
        self._cache = _BoundedTTLCache(max_entries=128, ttl_seconds=300)

    def _cache_key(self, request: ChatRequest) -> Tuple[str, int, str, str]:
        normalized_q = " ".join(request.message.lower().split())
        effective_k = request.top_k or self.retriever.settings.TOP_K
        return (
            normalized_q,
            effective_k,
            str(self.llm_service.provider_name),
            request.preferred_language,
        )

    @staticmethod
    def _extract_prior_entity_anchor(prior_text: str) -> str:
        """
        Extracts the primary subject/entity anchor (such as 'deluxe room' or
        'grand banquet hall') from a prior guest turn while discarding irrelevant
        pricing/timing predicate words that could dilute follow-up attribute queries.
        """
        normalized_prior = normalize_query_for_retrieval(prior_text)
        ordered_tokens = TheGrandoraRetriever._tokenize_ordered(normalized_prior)
        has_predicate_noise = any(tok in _ATTRIBUTE_FOLLOWUP_PREDICATES for tok in ordered_tokens)
        anchor_tokens = [tok for tok in ordered_tokens if tok not in _ATTRIBUTE_FOLLOWUP_PREDICATES]
        if anchor_tokens and not has_predicate_noise:
            # Preserve prior text verbatim when it contains no competing pricing/timing predicates
            return prior_text.strip()
        return " ".join(anchor_tokens).strip()

    def build_retrieval_query(self, request: ChatRequest) -> str:
        """
        Enriches genuinely elliptical or pronoun-based follow-up queries with recent guest
        entity context while avoiding irrelevant pricing predicate leakage and preserving
        explicit room/topic switches and out-of-domain guardrails.
        """
        base = request.message.strip()
        if not request.conversation_history:
            return base

        lower_text = base.lower()
        lower_words = set(lower_text.replace("?", " ").replace(".", " ").split())
        pronoun_cues = {
            "it", "its", "they", "them", "their", "this", "that",
            "those", "there", "these", "same", "both", "more", "above", "else",
        }
        has_pronoun = bool(lower_words & pronoun_cues) or any(cue in base for cue in MULTILINGUAL_FOLLOWUP_CUES)
        has_conversational_prefix = lower_text.startswith(("what about", "how about", "and what", "and how", "what else"))

        base_norm = normalize_query_for_retrieval(base)
        base_tokens = set(TheGrandoraRetriever._tokenize_ordered(base_norm))

        # Preserve out-of-vocabulary unknown entity rejections without leaking prior room context
        corpus_vocab = self.retriever._get_corpus_vocab() if hasattr(self.retriever, "_get_corpus_vocab") else set()
        if corpus_vocab and base_tokens:
            corrected_base = self.retriever._correct_query_tokens(base_tokens, corpus_vocab)
            allowed_non_kb = _ATTRIBUTE_FOLLOWUP_PREDICATES | {"wifi", "guest", "adult", "children", "bed"}
            unknown_entities = [
                tok
                for tok in corrected_base
                if tok not in corpus_vocab and tok not in allowed_non_kb and not tok.isdigit() and len(tok) >= 4
            ]
            if unknown_entities and not (corrected_base & _ROOM_ENTITY_TOKENS):
                return base

        # If the follow-up explicitly switches to a new primary room/topic entity
        # (for example, "What about the Executive Suite?" or "What are swimming pool timings?"),
        # do not prepend the previous turn's entity.
        base_primary_entities = base_tokens & _PRIMARY_TOPIC_ENTITIES
        if base_primary_entities and (not has_pronoun or bool(base_tokens & _ROOM_ENTITY_TOKENS)):
            return base

        needs_context = has_pronoun or has_conversational_prefix or len(base_tokens) <= 1
        if not needs_context:
            return base

        prior_user_msgs = [
            msg.content.strip()
            for msg in request.conversation_history
            if str(msg.role.value if hasattr(msg.role, "value") else msg.role) == "user" and msg.content.strip()
        ]
        if not prior_user_msgs:
            return base

        # Prefer the most recent prior turn containing a non-generic entity anchor
        for prior_msg in reversed(prior_user_msgs):
            anchor = self._extract_prior_entity_anchor(prior_msg)
            if anchor:
                return f"{anchor} {base}".strip()

        return f"{prior_user_msgs[-1]} {base}"

    _build_retrieval_query = build_retrieval_query

    @staticmethod
    def _is_blocked_query(raw_query: str) -> bool:
        """Checks prompt-injection/secret-extraction guardrails before and after normalization."""
        if is_secret_extraction_or_jailbreak(raw_query):
            return True
        normalized = normalize_query_for_retrieval(raw_query)
        return normalized != raw_query and is_secret_extraction_or_jailbreak(normalized)

    async def execute(self, request: ChatRequest) -> ChatResponse:
        """Executes full RAG pipeline for a guest query."""
        start_time = time.perf_counter()
        session_id = request.session_id or f"session_{int(time.time())}"

        # Use bounded cache only when there is no prior multi-turn conversation history
        use_cache = not request.conversation_history
        cache_key = self._cache_key(request) if use_cache else None
        if cache_key:
            cached = self._cache.get(cache_key)
            if cached:
                elapsed_ms = round((time.perf_counter() - start_time) * 1000, 2)
                return ChatResponse(
                    session_id=session_id,
                    message=cached["message"],
                    sources=cached["sources"],
                    response_time_ms=elapsed_ms,
                    model_used=f"{self.llm_service.provider_name} [cached]",
                )

        # Security guardrail: check raw query first, then normalized query so translated attacks cannot bypass
        if self._is_blocked_query(request.message):
            elapsed_ms = round((time.perf_counter() - start_time) * 1000, 2)
            return ChatResponse(
                session_id=session_id,
                message=PROMPT_INJECTION_REFUSAL_RESPONSE,
                sources=[],
                response_time_ms=elapsed_ms,
                model_used=self.llm_service.provider_name,
            )

        # Step 1: Retrieve relevant verified context chunks
        retrieval_query = self._build_retrieval_query(request)
        sources: list[SourceChunk] = self.retriever.get_relevant_chunks(
            query=retrieval_query,
            top_k=request.top_k,
        )

        # Anti-hallucination guardrail: if no relevant verified docs exist, do not guess
        if not sources:
            elapsed_ms = round((time.perf_counter() - start_time) * 1000, 2)
            return ChatResponse(
                session_id=session_id,
                message=UNAVAILABLE_INFO_RESPONSE,
                sources=[],
                response_time_ms=elapsed_ms,
                model_used=self.llm_service.provider_name,
            )

        context_texts = [s.content for s in sources]

        # Step 2: Build grounded hospitality prompt
        prompt = build_concierge_prompt(
            query=request.message,
            context_chunks=context_texts,
            history=request.conversation_history,
            preferred_language=request.preferred_language,
        )

        # Step 3: Invoke LLM service
        raw_response = await self.llm_service.generate(
            prompt=prompt,
            system_instruction=CONCIERGE_SYSTEM_PROMPT,
        )

        # Step 4: Clean and format response (never cache transient fallback outage responses)
        is_fallback_reply = (raw_response or "").startswith(
            "Official hotel documentation excerpts have been retrieved from the Knowledge Base"
        )
        final_text = clean_concierge_response(raw_response)
        elapsed_ms = round((time.perf_counter() - start_time) * 1000, 2)

        if cache_key and final_text and not is_fallback_reply:
            self._cache.set(cache_key, {"message": final_text, "sources": sources})

        override_name = getattr(self.llm_service, "_last_used_model_name", None)
        model_label = override_name if (isinstance(override_name, str) and override_name) else str(self.llm_service.provider_name)
        if is_fallback_reply and "fallback" not in model_label.lower() and "mock" not in model_label.lower():
            model_label = f"{model_label} [fallback]"

        logger.info(f"RAG Pipeline completed in {elapsed_ms}ms ({len(sources)} sources cited)")

        return ChatResponse(
            session_id=session_id,
            message=final_text,
            sources=sources,
            response_time_ms=elapsed_ms,
            model_used=model_label,
        )

    async def execute_stream(self, request: ChatRequest) -> AsyncGenerator[str, None]:
        """Streams response tokens as they are generated by the LLM."""
        if self._is_blocked_query(request.message):
            yield PROMPT_INJECTION_REFUSAL_RESPONSE
            return
        retrieval_query = self._build_retrieval_query(request)
        sources: list[SourceChunk] = self.retriever.get_relevant_chunks(
            query=retrieval_query,
            top_k=request.top_k,
        )
        async for chunk in self.execute_stream_with_sources(request, sources):
            yield chunk

    async def execute_stream_with_sources(
        self,
        request: ChatRequest,
        sources: list[SourceChunk],
    ) -> AsyncGenerator[str, None]:
        """Streams response tokens using pre-fetched verified chunks."""
        if self._is_blocked_query(request.message):
            yield PROMPT_INJECTION_REFUSAL_RESPONSE
            return
        if not sources:
            yield UNAVAILABLE_INFO_RESPONSE
            return

        context_texts = [s.content for s in sources]
        prompt = build_concierge_prompt(
            query=request.message,
            context_chunks=context_texts,
            history=request.conversation_history,
            preferred_language=request.preferred_language,
        )

        async for chunk in self.llm_service.generate_stream(
            prompt=prompt,
            system_instruction=CONCIERGE_SYSTEM_PROMPT,
        ):
            yield chunk
