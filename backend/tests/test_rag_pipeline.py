"""
Unit tests for Prompt Template and RAG Pipeline execution.
"""

import pytest
from app.models.chat_models import ChatRequest, ChatMessage, MessageRole
from app.rag.prompt_template import build_concierge_prompt, CONCIERGE_SYSTEM_PROMPT
from app.rag.rag_pipeline import RAGPipeline
from app.rag.vector_store import TheGrandoraVectorStore
from app.rag.retriever import TheGrandoraRetriever
from app.services.llm_service import LLMService


def test_prompt_template_builder():
    """Tests assembling prompt with context and history."""
    query = "What is the check out policy?"
    contexts = ["Check out is at 11:00 AM.", "Check in is at 2:00 PM at NIST, Brahmapur."]
    history = [
        ChatMessage(role=MessageRole.USER, content="Hello"),
        ChatMessage(role=MessageRole.ASSISTANT, content="Welcome to The Grandora Hotel.")
    ]

    prompt = build_concierge_prompt(query=query, context_chunks=contexts, history=history)

    assert "[HOTEL OFFICIAL CONTEXT]" in prompt
    assert "Check out is at 11:00 AM." in prompt
    assert "[PREVIOUS CONVERSATION]" in prompt
    assert "Guest: Hello" in prompt
    assert "[GUEST INQUIRY]" in prompt
    assert query in prompt


def test_rag_pipeline_execution():
    """Tests full pipeline run using initialized vector store and safe concierge LLM."""
    import asyncio
    vector_store = TheGrandoraVectorStore()
    retriever = TheGrandoraRetriever(vector_store)
    llm_service = LLMService(provider="mock")
    pipeline = RAGPipeline(retriever=retriever, llm_service=llm_service)

    req = ChatRequest(
        message="What are your dining options and restaurants?",
        session_id="test_sess_01"
    )

    response = asyncio.run(pipeline.execute(req))

    assert response.session_id == "test_sess_01"
    assert len(response.message) > 30
    assert response.response_time_ms >= 0
    assert response.model_used is not None


def test_llm_service_safe_fallback_no_hallucination():
    """Verifies fallback LLM service safely acknowledges retrieved facts without fabricating."""
    llm_service = LLMService(provider="mock")

    # When context is present
    context = "Deluxe Room rate is INR 3,000 per night excluding GST. Check-in is 2:00 PM."
    reply = llm_service.generate_response(prompt="What is the Deluxe rate?", context=context)
    assert len(reply) > 20
    assert "9692229676" in reply
    assert "temporarily unavailable" in reply
    assert "GEMINI_API_KEY" not in reply

    # When context is absent, must direct to front desk rather than inventing false facts
    empty_reply = llm_service.generate_response(prompt="What is the price of a helicopter tour?", context="")
    assert "Front Desk" in empty_reply or "9692229676" in empty_reply
