"""
LLM abstraction service supporting the modern Google Gen AI SDK (`google-genai`),
xAI Grok, OpenAI, and a safe, non-hallucinating fallback.

Includes:
- Timeout enforcement (`LLM_TIMEOUT_SECONDS`)
- Bounded exponential-backoff retries (`LLM_MAX_RETRIES`)
- Event-loop-safe concurrency limiting (`asyncio.Semaphore`)
- Streaming support across Gemini, Grok, OpenAI, and safe fallback without partial-stream corruption
"""

import asyncio
import queue
import threading
from typing import Any, AsyncGenerator, Dict, Optional, Tuple

from app.core.config import get_settings
from app.core.logging_config import logger


class LLMStreamInterruptedError(RuntimeError):
    """Raised when an LLM stream fails or times out after partial tokens were already yielded."""


_PERMANENT_AUTH_TOKENS = (
    "401",
    "403",
    "unauthenticated",
    "permission_denied",
    "api_key_invalid",
    "api key not valid",
    "invalid api key",
    "invalid_api_key",
    "unauthorized",
)


def _is_permanent_auth_error(exc: Exception) -> bool:
    """Identifies permanent credential/authorization errors that must not retry or fail over."""
    msg = str(exc or "").lower()
    return any(tok in msg for tok in _PERMANENT_AUTH_TOKENS)


class LLMService:
    """Multi-provider LLM interface with resilience controls and safe fallback."""

    def __init__(self, provider: Optional[str] = None):
        self.settings = get_settings()
        self.provider = (provider or self.settings.LLM_PROVIDER).lower()
        self._active_model_name = "Fallback Assistant (LLM API Key Required)"
        self._last_used_model_name: Optional[str] = None
        self._semaphore_lock = threading.Lock()
        self._semaphores: Dict[int, Tuple[asyncio.AbstractEventLoop, asyncio.Semaphore]] = {}
        self._init_client()

    def _get_semaphore(self) -> asyncio.Semaphore:
        """Returns an asyncio.Semaphore bound safely to the active running event loop."""
        loop = asyncio.get_running_loop()
        loop_id = id(loop)
        with self._semaphore_lock:
            entry = self._semaphores.get(loop_id)
            if entry is None or entry[0] is not loop or entry[0].is_closed():
                sem = asyncio.Semaphore(max(1, int(self.settings.LLM_MAX_CONCURRENT_REQUESTS)))
                self._semaphores[loop_id] = (loop, sem)
                return sem
            return entry[1]

    def _init_client(self) -> None:
        """Initializes API clients using supported official SDKs."""
        self.client = None

        # 1. Google Gemini via supported `google-genai` SDK
        if (
            self.provider == "gemini"
            and self.settings.GEMINI_API_KEY
            and self.settings.GEMINI_API_KEY not in ("MY_GEMINI_API_KEY", "your-gemini-api-key-here")
        ):
            try:
                from google import genai
                from google.genai import types
                per_attempt_ms = int(
                    min(max(5.0, float(self.settings.LLM_TIMEOUT_SECONDS)), 12.0 if int(self.settings.LLM_MAX_RETRIES) > 0 else 30.0) * 1000
                )
                self.client = genai.Client(
                    api_key=self.settings.GEMINI_API_KEY,
                    http_options=types.HttpOptions(timeout=per_attempt_ms),
                )
                self._active_model_name = f"Google Gemini ({self.settings.GEMINI_MODEL})"
                logger.info(f"Initialized Google Gen AI client ({self.settings.GEMINI_MODEL})")
                return
            except Exception as e:
                logger.warning(f"Failed to initialize Google Gen AI client ({type(e).__name__}). Defaulting to fallback.")
                self.provider = "fallback"

        # 2. Grok (xAI) via OpenAI-compatible AsyncOpenAI SDK
        elif self.provider in ["grok", "xai"]:
            api_key = self.settings.GROK_API_KEY or settings_fallback_key(self.settings)
            if api_key and api_key not in ("xai-your-grok-api-key-here", "your-grok-api-key-here"):
                try:
                    from openai import AsyncOpenAI
                    self.client = AsyncOpenAI(
                        api_key=api_key,
                        base_url=self.settings.GROK_BASE_URL,
                        timeout=self.settings.LLM_TIMEOUT_SECONDS,
                    )
                    self._active_model_name = f"xAI Grok ({self.settings.GROK_MODEL})"
                    logger.info(f"Initialized xAI Grok client ({self.settings.GROK_MODEL})")
                    return
                except Exception as e:
                    logger.warning(f"Failed to initialize Grok client ({type(e).__name__}). Defaulting to fallback.")
                    self.provider = "fallback"

        # 3. OpenAI
        elif (
            self.provider == "openai"
            and self.settings.OPENAI_API_KEY
            and self.settings.OPENAI_API_KEY != "your-openai-api-key-here"
        ):
            try:
                from openai import AsyncOpenAI
                self.client = AsyncOpenAI(
                    api_key=self.settings.OPENAI_API_KEY,
                    timeout=self.settings.LLM_TIMEOUT_SECONDS,
                )
                self._active_model_name = f"OpenAI ({self.settings.OPENAI_MODEL})"
                logger.info(f"Initialized OpenAI client ({self.settings.OPENAI_MODEL})")
                return
            except Exception as e:
                logger.warning(f"Failed to initialize OpenAI client ({type(e).__name__}). Defaulting to fallback.")
                self.provider = "fallback"

        # 4. Safe fallback
        self.provider = "fallback"
        self._active_model_name = "Fallback Assistant (Gemini / Grok API Key Required)"
        logger.info("Operating in safe Fallback mode (no fabricated facts).")

    @staticmethod
    def _extract_stream_chunk_text(chunk: Any) -> str:
        """Safely extracts delta text from OpenAI/Grok streaming chunks without IndexError."""
        choices = getattr(chunk, "choices", None)
        if not choices:
            return ""
        first_choice = choices[0]
        delta = getattr(first_choice, "delta", None)
        if delta is None:
            return ""
        content = getattr(delta, "content", None)
        return content if isinstance(content, str) else ""

    @staticmethod
    def _extract_completion_text(response: Any) -> str:
        """Safely extracts completion message content from OpenAI/Grok responses."""
        choices = getattr(response, "choices", None)
        if not choices:
            return ""
        message = getattr(choices[0], "message", None)
        content = getattr(message, "content", None) if message is not None else None
        return content if isinstance(content, str) else ""

    def generate_response(self, prompt: str, context: str = "") -> str:
        """Synchronous helper for deterministic safe fallback testing."""
        combined = f"[HOTEL OFFICIAL CONTEXT]\n{context}\n\n[GUEST INQUIRY]\n{prompt}" if context else prompt
        return self._generate_safe_fallback(combined)

    @property
    def provider_name(self) -> str:
        return self._active_model_name

    @property
    def last_used_model_name(self) -> str:
        return getattr(self, "_last_used_model_name", None) or self._active_model_name

    def _gemini_model_candidates(self) -> list[str]:
        """Returns ordered, deduplicated Gemini models starting with GEMINI_MODEL then fallbacks."""
        candidates = [self.settings.GEMINI_MODEL]
        for fb in getattr(self.settings, "GEMINI_FALLBACK_MODELS", []) or []:
            if fb and fb not in candidates:
                candidates.append(fb)
        return [m.strip() for m in candidates if m and m.strip()]

    @staticmethod
    def _build_gemini_config(system_instruction: str):
        from google.genai import types
        kwargs: Dict[str, Any] = {
            "system_instruction": system_instruction or None,
            "temperature": 0.2,
            "max_output_tokens": 768,
        }
        if hasattr(types, "AutomaticFunctionCallingConfig"):
            kwargs["automatic_function_calling"] = types.AutomaticFunctionCallingConfig(disable=True)
        return types.GenerateContentConfig(**kwargs)

    def _call_gemini_sync(
        self,
        prompt: str,
        system_instruction: str,
        model_name: Optional[str] = None,
    ) -> str:
        target_model = model_name or self.settings.GEMINI_MODEL
        config = self._build_gemini_config(system_instruction)
        response = self.client.models.generate_content(
            model=target_model,
            contents=prompt,
            config=config,
        )
        return response.text or ""

    async def generate(self, prompt: str, system_instruction: str = "") -> str:
        """Generates completion with concurrency bounds, timeout, bounded retries, and Gemini model failover."""
        self._last_used_model_name = None
        if self.provider == "fallback" or not self.client:
            return self._generate_safe_fallback(prompt)

        timeout_sec = max(5.0, float(self.settings.LLM_TIMEOUT_SECONDS))
        max_retries = max(0, int(self.settings.LLM_MAX_RETRIES))
        per_attempt_timeout = min(timeout_sec, 12.0) if (self.provider == "gemini" and max_retries > 0) else timeout_sec
        semaphore = self._get_semaphore()

        async with semaphore:
            if self.provider == "gemini":
                candidates = self._gemini_model_candidates()
                abort_auth = False
                for idx, candidate_model in enumerate(candidates):
                    if abort_auth:
                        break
                    attempts_for_model = 2 if (idx == 0 and max_retries > 0) else 1
                    for attempt in range(attempts_for_model):
                        try:
                            result = await asyncio.wait_for(
                                asyncio.to_thread(
                                    self._call_gemini_sync,
                                    prompt,
                                    system_instruction,
                                    candidate_model,
                                ),
                                timeout=per_attempt_timeout,
                            )
                            if result and result.strip():
                                self._last_used_model_name = f"Google Gemini ({candidate_model})"
                                return result
                            raise ValueError("Gemini returned empty response text.")
                        except asyncio.CancelledError:
                            raise
                        except Exception as e:
                            logger.warning(
                                f"Gemini model '{candidate_model}' attempt {attempt + 1}/{attempts_for_model} failed ({type(e).__name__})"
                            )
                            if _is_permanent_auth_error(e):
                                logger.error(
                                    "Permanent Gemini authentication error detected; aborting retries immediately."
                                )
                                abort_auth = True
                                break
                            # Fast failover to backup Gemini model immediately on 404/504 without burning retry sleep
                            msg_lower = str(e).lower()
                            if "404" in msg_lower or "not_found" in msg_lower or "deadline_exceeded" in msg_lower:
                                break
                            if attempt + 1 < attempts_for_model:
                                await asyncio.sleep(0.35)
                logger.error("All Gemini candidate models exhausted. Emitting safe fallback.")
                return self._generate_safe_fallback(prompt)

            for attempt in range(max_retries + 1):
                try:
                    if self.provider in ["grok", "xai", "openai"]:
                        messages = []
                        if system_instruction:
                            messages.append({"role": "system", "content": system_instruction})
                        messages.append({"role": "user", "content": prompt})

                        model_name = (
                            self.settings.GROK_MODEL
                            if self.provider in ["grok", "xai"]
                            else self.settings.OPENAI_MODEL
                        )
                        response = await asyncio.wait_for(
                            self.client.chat.completions.create(
                                model=model_name,
                                messages=messages,
                                temperature=0.2,
                            ),
                            timeout=timeout_sec,
                        )
                        text = self._extract_completion_text(response)
                        if text:
                            return text
                        raise ValueError("LLM returned empty completion choices.")

                except asyncio.CancelledError:
                    raise
                except Exception as e:
                    if _is_permanent_auth_error(e):
                        logger.error(f"Permanent {self.provider.upper()} authentication error; aborting retries.")
                        return self._generate_safe_fallback(prompt)
                    is_last = attempt >= max_retries
                    logger.warning(
                        f"LLM call attempt {attempt + 1}/{max_retries + 1} failed ({type(e).__name__})"
                    )
                    if is_last:
                        logger.error(f"All LLM attempts exhausted ({self.provider}). Emitting safe fallback.")
                        return self._generate_safe_fallback(prompt)
                    await asyncio.sleep(min(2.0, 0.4 * (2 ** attempt)))

        return self._generate_safe_fallback(prompt)

    async def _stream_safe_fallback(self, prompt: str) -> AsyncGenerator[str, None]:
        """Streams the verified deterministic fallback word-by-word before any provider output exists."""
        fallback_text = self._generate_safe_fallback(prompt)
        words = fallback_text.split(" ")
        for i, word in enumerate(words):
            yield word + (" " if i < len(words) - 1 else "")
            await asyncio.sleep(0.01)

    async def generate_stream(self, prompt: str, system_instruction: str = "") -> AsyncGenerator[str, None]:
        """
        Streams tokens from Gemini, Grok, OpenAI, or safe fallback.
        - Failures *before* yielding any tokens safely fail over across Gemini candidate models, then fallback stream.
        - Failures or timeouts *after* partial tokens have already been yielded NEVER append fallback text;
          instead they raise LLMStreamInterruptedError so callers can handle partial responses cleanly.
        """
        self._last_used_model_name = None
        timeout_sec = max(5.0, float(self.settings.LLM_TIMEOUT_SECONDS))
        semaphore = self._get_semaphore()

        if self.provider == "gemini" and self.client:
            async with semaphore:
                abort_stream_auth = False
                for candidate_model in self._gemini_model_candidates():
                    if abort_stream_auth:
                        break
                    q: queue.Queue = queue.Queue()
                    sentinel = object()
                    stop_event = threading.Event()

                    def _stream_worker(target_model: str = candidate_model, q_ref: queue.Queue = q, sent_obj: object = sentinel, ev: threading.Event = stop_event) -> None:
                        try:
                            config = self._build_gemini_config(system_instruction)
                            for chunk in self.client.models.generate_content_stream(
                                model=target_model,
                                contents=prompt,
                                config=config,
                            ):
                                if ev.is_set():
                                    break
                                text = getattr(chunk, "text", None)
                                if text:
                                    q_ref.put(text)
                        except Exception as exc:
                            if not ev.is_set():
                                q_ref.put(exc)
                        finally:
                            q_ref.put(sent_obj)

                    worker = threading.Thread(target=_stream_worker, daemon=True)
                    worker.start()

                    yielded_any = False
                    per_model_timeout = min(timeout_sec, 12.0)
                    deadline = asyncio.get_running_loop().time() + per_model_timeout
                    try:
                        while True:
                            remaining = deadline - asyncio.get_running_loop().time()
                            if remaining <= 0:
                                logger.warning(f"Gemini streaming timed out on '{candidate_model}'.")
                                if yielded_any:
                                    raise LLMStreamInterruptedError(
                                        "The AI concierge response was interrupted due to a provider timeout."
                                    )
                                break
                            try:
                                item = await asyncio.to_thread(q.get, True, min(0.5, remaining))
                            except queue.Empty:
                                continue

                            if item is sentinel:
                                if yielded_any:
                                    self._last_used_model_name = f"Google Gemini ({candidate_model})"
                                    return
                                break
                            if isinstance(item, Exception):
                                logger.warning(
                                    f"Gemini streaming error on '{candidate_model}' ({type(item).__name__})."
                                )
                                if yielded_any:
                                    raise LLMStreamInterruptedError(
                                        "The AI concierge response was interrupted by a provider error."
                                    )
                                if _is_permanent_auth_error(item):
                                    logger.error(
                                        "Permanent Gemini authentication error during stream setup; skipping remaining candidates."
                                    )
                                    abort_stream_auth = True
                                break
                            yielded_any = True
                            self._last_used_model_name = f"Google Gemini ({candidate_model})"
                            yield str(item)
                    except asyncio.CancelledError:
                        stop_event.set()
                        raise
                    finally:
                        stop_event.set()

        elif self.provider in ["grok", "xai", "openai"] and self.client:
            async with semaphore:
                yielded_any = False
                stream = None
                try:
                    messages = []
                    if system_instruction:
                        messages.append({"role": "system", "content": system_instruction})
                    messages.append({"role": "user", "content": prompt})

                    model_name = (
                        self.settings.GROK_MODEL
                        if self.provider in ["grok", "xai"]
                        else self.settings.OPENAI_MODEL
                    )
                    deadline = asyncio.get_running_loop().time() + timeout_sec
                    stream = await asyncio.wait_for(
                        self.client.chat.completions.create(
                            model=model_name,
                            messages=messages,
                            temperature=0.2,
                            stream=True,
                        ),
                        timeout=timeout_sec,
                    )
                    stream_iter = stream.__aiter__()
                    while True:
                        remaining = deadline - asyncio.get_running_loop().time()
                        if remaining <= 0:
                            raise asyncio.TimeoutError("LLM stream deadline exceeded")
                        try:
                            chunk = await asyncio.wait_for(stream_iter.__anext__(), timeout=remaining)
                        except StopAsyncIteration:
                            break

                        delta = self._extract_stream_chunk_text(chunk)
                        if delta:
                            yielded_any = True
                            yield delta

                    if yielded_any:
                        return
                except asyncio.CancelledError:
                    raise
                except Exception as e:
                    logger.warning(f"{self.provider.upper()} streaming failed ({type(e).__name__}).")
                    if yielded_any:
                        raise LLMStreamInterruptedError(
                            "The AI concierge stream was interrupted before completion. Please retry."
                        ) from e
                finally:
                    if stream is not None and hasattr(stream, "close"):
                        try:
                            close_res = stream.close()
                            if asyncio.iscoroutine(close_res):
                                await close_res
                        except Exception:
                            pass

        # Safe fallback only when no provider output was streamed yet
        async for token in self._stream_safe_fallback(prompt):
            yield token

    def _generate_safe_fallback(self, prompt: str) -> str:
        """
        Safe, un-fabricated fallback response when external LLM API is unavailable.
        Never invents prices, policies, addresses, contact details, or availability.
        """
        has_context = "[HOTEL OFFICIAL CONTEXT]" in prompt and "No official documentation found." not in prompt

        if has_context:
            return (
                "Official hotel documentation excerpts have been retrieved from the Knowledge Base and cited in your reference panel.\n\n"
                "**Please Note:** Our automated AI answering service is temporarily unavailable; therefore, "
                "no speculative or unverified statements are generated.\n\n"
                "For confirmed reservations, room availability, and written quotations, please contact The Grandora Hotel Front Desk directly:\n"
                "• **Front Desk Phone:** 9692229676 (24 hours)\n"
                "• **Email:** thegrandorahotel@gmail.com\n"
                "• **Address:** Institute Park, Pallur Hills, Golanthara, NIST, Brahmapur (Berhampur), Odisha 761008\n"
                "• **Document Status:** Draft – subject to written management approval."
            )

        return (
            "I'm sorry, that information is not currently available in our verified hotel knowledge base. "
            "Please contact hotel management for confirmation.\n\n"
            "• **Front Desk Phone:** 9692229676 (24 hours)\n"
            "• **Email:** thegrandorahotel@gmail.com\n"
            "• **Location:** Institute Park, Pallur Hills, Golanthara, NIST, Brahmapur (Berhampur), Odisha 761008, India."
        )


def settings_fallback_key(settings: Any) -> str:
    return getattr(settings, "OPENAI_API_KEY", "") or ""


_LLM_SERVICE_SINGLETON: Optional[LLMService] = None


def get_llm_service() -> LLMService:
    global _LLM_SERVICE_SINGLETON
    if _LLM_SERVICE_SINGLETON is None:
        _LLM_SERVICE_SINGLETON = LLMService()
    return _LLM_SERVICE_SINGLETON
