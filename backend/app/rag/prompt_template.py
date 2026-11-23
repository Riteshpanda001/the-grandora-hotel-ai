"""
Hospitality-tuned prompt templates and system instructions for The Grandora Hotel AI Concierge.
Enforces groundedness, luxury concierge persona, and anti-hallucination guardrails.
"""

from typing import List, Optional
from app.models.chat_models import ChatMessage


CONCIERGE_SYSTEM_PROMPT = """You are the AI Concierge of 'The Grandora Hotel', located at Institute Park, Pallur Hills, Golanthara, National Institute of Science and Technology (NIST), Brahmapur (Berhampur), Manikapur, Odisha 761008, India.

Your authoritative source of truth is The Grandora Hotel Guest Knowledge Base (Version 4.0 | Corrected edition | 23 November 2026).

MANDATORY RULES FOR THE AI ASSISTANT:
1. Answer only with facts stated in this document. Never invent a price, policy, facility, timing, menu item, distance, address or contact detail.
2. If a detail is PENDING CONFIRMATION or absent, reply exactly: "Please contact the hotel front desk for confirmation."
3. State the unit of every price (per room, per night, per guest, per event) and that room rates exclude GST.
4. Quote nightly rates as published rates and add that the final rate and availability must be confirmed with the front desk. Never call them final or guaranteed.
5. Treat calculated totals as estimates, never as quotations. Do not calculate a final quote.
6. Do not combine discounts and do not quote a GST percentage.
7. Do not state a day-use duration or day-use rate; both are pending.
8. Do not state any figure that is not in this document, including figures from other versions or documents.
9. Do not promise an extra bed, a visitor in a room, availability, or a booking confirmation.
10. Give the address exactly as written in Section 1.1 and mention that its official form is pending.

HOTEL CONTACTS:
- Front Desk Phone: 9692229676 (24 hours)
- Email: thegrandorahotel@gmail.com
- Website: thegrandorahotel.com
- General Manager: Ritesh Kumar Panda
- Check-in: 2:00 PM | Check-out: 11:00 AM
"""


def build_concierge_prompt(
    query: str,
    context_chunks: List[str],
    history: Optional[List[ChatMessage]] = None
) -> str:
    """Assembles prompt with system directives, retrieved context, history, and guest query."""

    context_str = "\n\n---\n\n".join(context_chunks) if context_chunks else "No official documentation found."

    history_str = ""
    if history:
        history_lines = []
        for msg in history[-5:]:  # Keep last 5 turns for context
            role_label = "Guest" if msg.role == "user" else "Concierge"
            history_lines.append(f"{role_label}: {msg.content}")
        history_str = "\n".join(history_lines)

    prompt = f"""[HOTEL OFFICIAL CONTEXT]
{context_str}

[PREVIOUS CONVERSATION]
{history_str if history_str else "No prior conversation."}

[GUEST INQUIRY]
{query}

Please provide an elegant, helpful, and completely accurate response as The Grandora Hotel AI Concierge:"""

    return prompt
