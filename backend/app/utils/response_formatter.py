"""
Response formatting and citation processing helpers.
"""

import re
from typing import List
from app.models.chat_models import SourceChunk
from app.core.logging_config import SensitiveDataFilter


def format_sources(chunks: List[SourceChunk]) -> str:
    """Formats source citations into a clean Markdown block."""
    if not chunks:
        return ""

    lines = ["\n\n**Official Hotel References:**"]
    for i, c in enumerate(chunks, 1):
        page_info = f" (Page {c.page_number})" if c.page_number else ""
        lines.append(f"{i}. *{c.document_name}*{page_info} - [Relevance: {c.score:.0%}]")

    return "\n".join(lines)


def clean_concierge_response(raw_text: str) -> str:
    """
    Cleans raw LLM response, removes artifact tokens, and ensures
    appropriate Grandora hospitality presentation.
    """
    if not raw_text:
        return (
            "Welcome to The Grandora Hotel. I am at your service. "
            "How may I assist you with your stay today?"
        )
    
    cleaned = raw_text.strip()
    # Strip potential markdown code block wraps if the LLM accidentally returned them
    if cleaned.startswith("```markdown"):
        cleaned = cleaned[11:]
    elif cleaned.startswith("```"):
        cleaned = cleaned[3:]
    if cleaned.endswith("```"):
        cleaned = cleaned[:-3]

    cleaned = SensitiveDataFilter.sanitize(cleaned)
    cleaned = re.sub(
        r"\[(?:HOTEL OFFICIAL CONTEXT|PREVIOUS CONVERSATION|GUEST INQUIRY|RESPONSE LANGUAGE PREFERENCE)\]",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )

    return cleaned.strip()
