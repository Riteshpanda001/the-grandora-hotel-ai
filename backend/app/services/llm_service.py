"""
LLM abstraction service supporting Google Gemini, OpenAI, and a safe, non-hallucinating fallback.
Adheres strictly to Phase 5: Never fabricates hotel prices, policies, or facts when LLM is unavailable.
"""

import asyncio
from typing import AsyncGenerator, Optional
from app.core.config import get_settings
from app.core.logging_config import logger


class LLMService:
    """Multi-provider LLM interface with safe un-fabricated fallback."""

    def __init__(self, provider: Optional[str] = None):
        self.settings = get_settings()
        self.provider = (provider or self.settings.LLM_PROVIDER).lower()
        self._active_model_name = "Fallback Assistant (Gemini API Key Required)"
        self._init_client()

    def _init_client(self):
        """Initializes API clients based on configured provider."""
        self.client = None

        # 1. Google Gemini via google-genai or google.generativeai
        if self.provider == "gemini" and self.settings.GEMINI_API_KEY and self.settings.GEMINI_API_KEY != "MY_GEMINI_API_KEY":
            try:
                try:
                    from google import genai
                    self.client = genai.Client(api_key=self.settings.GEMINI_API_KEY)
                    self._use_modern_gemini = True
                    self._active_model_name = f"Google Gemini ({self.settings.GEMINI_MODEL})"
                    logger.info(f"Initialized modern google-genai client ({self.settings.GEMINI_MODEL})")
                except ImportError:
                    import google.generativeai as legacy_genai
                    legacy_genai.configure(api_key=self.settings.GEMINI_API_KEY)
                    self.client = legacy_genai.GenerativeModel(self.settings.GEMINI_MODEL)
                    self._use_modern_gemini = False
                    self._active_model_name = f"Google Gemini ({self.settings.GEMINI_MODEL})"
                    logger.info(f"Initialized google.generativeai client ({self.settings.GEMINI_MODEL})")
                return
            except Exception as e:
                logger.warning(f"Failed to initialize Gemini client: {e}. Defaulting to safe fallback.")
                self.provider = "fallback"

        # 2. Grok (xAI) via OpenAI-compatible SDK
        elif self.provider in ["grok", "xai"]:
            api_key = self.settings.GROK_API_KEY or self.settings.OPENAI_API_KEY
            if api_key:
                try:
                    from openai import AsyncOpenAI
                    self.client = AsyncOpenAI(
                        api_key=api_key,
                        base_url=self.settings.GROK_BASE_URL
                    )
                    self._active_model_name = f"xAI Grok ({self.settings.GROK_MODEL})"
                    logger.info(f"Initialized xAI Grok client ({self.settings.GROK_MODEL}) at {self.settings.GROK_BASE_URL}")
                    return
                except Exception as e:
                    logger.warning(f"Failed to initialize Grok client: {e}. Defaulting to safe fallback.")
                    self.provider = "fallback"

        # 3. OpenAI
        elif self.provider == "openai" and self.settings.OPENAI_API_KEY:
            try:
                from openai import AsyncOpenAI
                self.client = AsyncOpenAI(api_key=self.settings.OPENAI_API_KEY)
                self._active_model_name = f"OpenAI ({self.settings.OPENAI_MODEL})"
                logger.info(f"Initialized OpenAI client ({self.settings.OPENAI_MODEL})")
                return
            except Exception as e:
                logger.warning(f"Failed to initialize OpenAI client: {e}. Defaulting to safe fallback.")
                self.provider = "fallback"

        # 4. Default to safe fallback (no fabricated facts)
        self.provider = "fallback"
        self._active_model_name = "Fallback Assistant (Gemini / Grok API Key Required)"
        logger.info("Operating in safe Fallback mode (no fabricated facts; Gemini API key required for live AI responses).")

    def generate_response(self, prompt: str, context: str = "") -> str:
        """Synchronous helper for fallback generation without async event loop."""
        combined = f"[HOTEL OFFICIAL CONTEXT]\n{context}\n\n[GUEST INQUIRY]\n{prompt}" if context else prompt
        return self._generate_safe_fallback(combined)

    @property
    def provider_name(self) -> str:
        return self._active_model_name

    async def generate(self, prompt: str, system_instruction: str = "") -> str:
        """Generates completion from active LLM provider or safe un-fabricated fallback."""
        if self.provider == "gemini" and self.client:
            try:
                if getattr(self, "_use_modern_gemini", False):
                    # google-genai Client
                    response = await asyncio.to_thread(
                        self.client.models.generate_content,
                        model=self.settings.GEMINI_MODEL,
                        contents=prompt,
                        config={"system_instruction": system_instruction} if system_instruction else None
                    )
                    return response.text or ""
                else:
                    # google.generativeai
                    combined = f"{system_instruction}\n\n{prompt}" if system_instruction else prompt
                    response = await asyncio.to_thread(self.client.generate_content, combined)
                    return response.text or ""
            except Exception as e:
                logger.error(f"Gemini API call failed: {e}. Emitting safe fallback response.", exc_info=True)
                return self._generate_safe_fallback(prompt)

        elif self.provider in ["grok", "xai", "openai"] and self.client:
            try:
                messages = []
                if system_instruction:
                    messages.append({"role": "system", "content": system_instruction})
                messages.append({"role": "user", "content": prompt})

                model_name = self.settings.GROK_MODEL if self.provider in ["grok", "xai"] else self.settings.OPENAI_MODEL
                response = await self.client.chat.completions.create(
                    model=model_name,
                    messages=messages,
                    temperature=0.2,
                )
                return response.choices[0].message.content or ""
            except Exception as e:
                logger.error(f"{self.provider.upper()} API call failed: {e}. Emitting safe fallback response.", exc_info=True)
                return self._generate_safe_fallback(prompt)

        return self._generate_safe_fallback(prompt)

    async def generate_stream(self, prompt: str, system_instruction: str = "") -> AsyncGenerator[str, None]:
        """Streams tokens from LLM or safe fallback."""
        if self.provider in ["grok", "xai", "openai"] and self.client:
            try:
                messages = []
                if system_instruction:
                    messages.append({"role": "system", "content": system_instruction})
                messages.append({"role": "user", "content": prompt})

                model_name = self.settings.GROK_MODEL if self.provider in ["grok", "xai"] else self.settings.OPENAI_MODEL
                stream = await self.client.chat.completions.create(
                    model=model_name,
                    messages=messages,
                    temperature=0.2,
                    stream=True
                )
                async for chunk in stream:
                    delta = chunk.choices[0].delta.content or ""
                    if delta:
                        yield delta
                return
            except Exception as e:
                logger.error(f"{self.provider.upper()} streaming error: {e}")

        # Default streaming from safe fallback
        fallback_text = self._generate_safe_fallback(prompt)
        words = fallback_text.split(" ")
        for i, word in enumerate(words):
            yield word + (" " if i < len(words) - 1 else "")
            await asyncio.sleep(0.01)

    def _generate_safe_fallback(self, prompt: str) -> str:
        """
        Safe, un-fabricated fallback response.
        Mandate: Never fabricates prices, policies, addresses, contact details, or room features.
        """
        # If the user asked a question, check if there's retrieved context passed in the prompt
        has_context = "[HOTEL OFFICIAL CONTEXT]" in prompt and "No official documentation found." not in prompt

        if has_context:
            return (
                "Official hotel documentation excerpts have been retrieved from the Knowledge Base and cited in your reference panel.\n\n"
                "**Please Note:** Generative real-time AI answering requires a valid `GROK_API_KEY` or `GEMINI_API_KEY`. "
                "Because external LLM credentials returned an authentication error or are pending confirmation, "
                "no speculative or unverified statements are generated.\n\n"
                "For confirmed reservations, room availability, and written quotations, please contact The Grandora Hotel Front Desk directly:\n"
                "• **Front Desk Phone:** 9692229676 (24 hours)\n"
                "• **Email:** thegrandorahotel@gmail.com\n"
                "• **Address:** Institute Park, Pallur Hills, Golanthara, NIST, Brahmapur (Berhampur), Odisha 761008\n"
                "• **Document Status:** Draft – subject to written management approval."
            )

        return (
            "Welcome to The Grandora Hotel Information Assistant.\n\n"
            "Live generative AI responses require a valid `GROK_API_KEY` or `GEMINI_API_KEY`. "
            "To ensure absolute accuracy without fabricating unverified details, please consult the official documents cited or reach our 24-hour Front Desk:\n"
            "• **Phone:** 9692229676 (24 hours)\n"
            "• **Email:** thegrandorahotel@gmail.com\n"
            "• **Location:** Near NIST, Brahmapur (Berhampur), Odisha 761008, India."
        )


_LLM_SERVICE_SINGLETON: Optional[LLMService] = None


def get_llm_service() -> LLMService:
    global _LLM_SERVICE_SINGLETON
    if _LLM_SERVICE_SINGLETON is None:
        _LLM_SERVICE_SINGLETON = LLMService()
    return _LLM_SERVICE_SINGLETON
