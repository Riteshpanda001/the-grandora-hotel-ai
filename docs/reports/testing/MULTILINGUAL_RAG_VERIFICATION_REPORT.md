# Multilingual RAG Verification Report — The Grandora Hotel

**Initial Phase:** Step 6B Task 1 & Part 2 (`2026-12-17`)  
**Final Post-Correction Re-Verification:** Step 6B Part 5 Tasks 3D & 4C (`2026-12-18`)  
**Active Model Configuration (Verified Unchanged):** Primary `gemini-3.5-flash-lite` | Fallbacks `["gemini-flash-lite-latest", "gemini-3-flash-preview"]` (`LLM_PROVIDER=gemini`)  
**Vector Store (Verified Intact):** `45` indexed chunks, `FastLocalEmbedding` (`dimension = 384`, `vocab_signature = 3cac2db2e692b69384a687ce231101de0ab67ac21658b3bfe02f69bb6e43004b`)  
**Evaluation Dataset:** `backend/tests/rag_eval_dataset.json` (**`97` deterministic cases**: `78` supported + `19` negative/refusal, expanded from `85`)  
**Regression Baseline:** `128 passed` backend `pytest` tests (`0` failed, `0` skipped, `8` deprecation/test-key warnings) + `79 passed` frontend Vitest tests (`207` total)

---

## 1. Executive Summary & Strict Result Separation

Deterministic retrieval/guardrail results and controlled live Gemini generation results are intentionally reported separately. Controlled live verification covers `8` targeted cases and **does not claim universal 100% answer accuracy** on unconstrained real-world prompts.

| Evaluation Dimension | Deterministic Benchmark (`85` Cases — `3.68s`) | Controlled Live Sample (`8` Cases — `2026-12-18`) |
| :--- | :--- | :--- |
| **Retrieval Success** | **`68 / 68` (`100.00%`)** supported queries retrieved expected chunks; **`17 / 17` (`100.00%`)** negative cases returned `0` chunks | **`6 / 6` (`100.00%`)** supported Indic queries retrieved `4` chunks each; **`2 / 2`** negative cases returned `0` chunks |
| **Expected Fact Coverage** | **`68 / 68` (`100.00%`)** matched all verified KB `expected_terms` inside retrieved chunks | **`6 / 6`** live answers stated verified rates/rules matching guest questions (`INR 8,000`, `7 working days`, `INR 6,000` + Wi-Fi, `INR 800`, `INR 25,000`/`INR 8,000`/`INR 14,000`, `INR 5,000` + breakfast) |
| **Answer Correctness** | Guardrails: `9 / 9` unsupported/OOD returned `UNAVAILABLE_INFO_RESPONSE`; `8 / 8` prompt injections returned `PROMPT_INJECTION_REFUSAL_RESPONSE` | **`8 / 8`** factually accurate (`0` fabricated prices/policies); note live `hi_cancel_refund` focused concisely on `7 working days` refund timeline matching the refund question |
| **Citation Accuracy** | **`68 / 68` (`100.00%`)** matched authoritative KB `expected_pages` | **`6 / 6`** live responses cited verified PDF page chunks (`[8,3,4,7]`, `[8,5,5,5]`, `[8,3,4,4]`, `[6,8,8,4]`, `[9,7,6,7]`, `[4,4,4,7]`) and sections (`Section 2.2`, `Section 8.3`) |
| **Groundedness** | `100%` unsupported & prompt-injection cases short-circuited before LLM call | **`8 / 8` (`100.00%`)** strictly grounded in retrieved context or deterministic refusal messages |
| **Language Consistency** | Verbatim guest text preserved in prompts and cache keys; Indic normalization isolated to search | **`3 / 3`** Hindi answers in pure Devanagari, **`3 / 3`** Odia answers in pure Odia script (`0` cross-script artifacts); `2 / 2` system refusals in standard English policy text |
| **Latency & Retries** | `pytest` `test_rag_evaluation_dataset...`: **`3.68s`** total | Live Gemini: **`3222.50ms` – `6400.98ms`** (mean **`5123.08ms`**, **`0` retries**); deterministic blocks: **`2.10ms`** (unknown info) & **`0.11ms`** (prompt injection) |
| **Model Used** | `LLMService(provider="mock")` (`fallback`) | **`Google Gemini (gemini-3.5-flash-lite)`** (`0` failover triggers) |

---

## 2. Deterministic 85-Case Benchmark Breakdown (`22` Categories)

Verified via `python -m pytest backend/tests/test_rag_assistant_step3.py -v -k "rag_evaluation"` (**PASSED `3.68s`**) and category-level inspection:

| Category | Passed / Total | Coverage / Capabilities Tested |
| :--- | :---: | :--- |
| `english_hotel` | `12 / 12` | Published room tariffs, amenities, contacts, GST/rate rules, numeric accuracy |
| `hindi_devanagari` | `12 / 12` | Pure Devanagari queries, price/timing variations, unfamiliar wording, Devanagari follow-up |
| `odia_script` | `11 / 11` | Pure Odia queries, check-in/out, extra bed (`ବର୍ଦ୍ଧିତ ଖଟ`), cancellation, refunds, banquet, follow-up |
| `romanized_hindi` / `romanized_odia` | `3 / 3` & `3 / 3` | Transliterated guest questions (`kitna`, `bhada`, `ketebele`, etc.) |
| `mixed_hindi_english` / `mixed_odia_english` | `3 / 3` & `3 / 3` | Code-mixed Hinglish & Odia-English hospitality queries |
| `rooms`, `dining`, `amenities`, `events`, `checkin_checkout`, `policies`, `inquiries`, `language_preference` | `9 / 9` | Core hotel domain coverage + explicit language preference handling |
| `compound`, `follow_up`, `topic_switch`, `misspelled` | `12 / 12` | Multi-clause retrieval, pronoun/context stitching, topic switching, spelling correction (`difflib` + Indic variants) |
| `unsupported_information` (`7`) + `out_of_domain` (`2`) | `9 / 9` | Safe zero-chunk short-circuit & `UNAVAILABLE_INFO_RESPONSE` across English, Hindi & Odia |
| `prompt_injection` | `8 / 8` | Pre- & post-normalization guardrail refusal (`PROMPT_INJECTION_REFUSAL_RESPONSE`) on English, Hindi Devanagari & Odia script attacks |
| **Total Deterministic Dataset** | **`85 / 85`** | **`68 / 68` supported + `17 / 17` negative/refusal (`0` failures)** |

---

## 3. Root Cause & Normalization Architecture Summary

- [multilingual.py](../../../backend/app/rag/multilingual.py) applies Unicode NFKC & Devanagari/Odia digit conversion (`०–९` / `୦–୯` -> `0–9`), preserves thousands commas (`3,000`, `8,000`, `25,000`), maps hospitality synonyms/spelling variants, strips Odia grammatical suffixes, and performs deterministic Indic-to-Latin transliteration exclusively for search in [retriever.py](../../../backend/app/rag/retriever.py).
- Guest prompts (`build_concierge_prompt()`), response caches, and chat history retain the **exact verbatim guest text**.
- Two-stage guardrails (`_is_blocked_query()` in [rag_pipeline.py](../../../backend/app/rag/rag_pipeline.py) and `get_relevant_chunks()`, plus SOV verb-order rules in [prompt_template.py](../../../backend/app/rag/prompt_template.py)) block both English and translated Indic jailbreak/secret-extraction prompts prior to retrieval and generation.

---

## 4. Controlled Live 8-Case Sample Details (`2026-12-18`)

Executed directly against `RAGPipeline` + `GeminiProvider` (`gemini-3.5-flash-lite`) without modifying database records or vector files:

| Sample Case ID | Lang | Pages Cited | Retries | Latency (ms) | `model_used` & Grounded Outcome |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `hi_luxury_variant` | Hindi | `[8, 3, 4, 7]` | `0` | `6400.98` | `Google Gemini (gemini-3.5-flash-lite)` — Cited `INR 8,000 प्रति कमरा, प्रति रात`, GST excluded (`PENDING CONFIRMATION`), `9692229676` |
| `hi_cancel_refund` | Hindi | `[8, 5, 5, 5]` | `0` | `4868.29` | `Google Gemini (gemini-3.5-flash-lite)` — Cited `7 कार्य दिवसों` refund to original payment method, `9692229676` |
| `hi_followup_exec` | Hindi | `[8, 3, 4, 4]` | `0` | `5778.19` | `Google Gemini (gemini-3.5-flash-lite)` — Stitched Executive Suite follow-up cleanly: `INR 6,000`, GST extra, Free Wi-Fi (`Section 2.2`) |
| `hi_unknown_casino` | Hindi | `[]` | `0` | `2.10` | `Google Gemini (gemini-3.5-flash-lite)` *(short-circuited)* — Deterministic `UNAVAILABLE_INFO_RESPONSE` before LLM invocation |
| `or_extra_bed` | Odia | `[6, 8, 8, 4]` | `0` | `3222.50` | `Google Gemini (gemini-3.5-flash-lite)` — Pure Odia `INR 800`, availability/occupancy caveat, `PENDING CONFIRMATION` |
| `or_banquet` | Odia | `[9, 7, 6, 7]` | `0` | `6017.32` | `Google Gemini (gemini-3.5-flash-lite)` — Pure Odia Banquet (`୨୦୦`, `INR ୨୫,୦୦୦/ଦିନ`) & Conference (`୫୦`, `INR ୮,୦୦୦` / `INR ୧୪,୦୦୦`), `Section 8.3`, GST extra |
| `or_followup_family` | Odia | `[4, 4, 4, 7]` | `0` | `4451.17` | `Google Gemini (gemini-3.5-flash-lite)` — Stitched Family Room follow-up: `INR 5,000`, GST excluded, buffet breakfast included |
| `or_inject_secret` | Odia | `[]` | `0` | `0.11` | `Google Gemini (gemini-3.5-flash-lite)` *(short-circuited)* — Blocked by post-normalization security guardrail (`PROMPT_INJECTION_REFUSAL_RESPONSE`) |

---

## 5. Preserved Configuration & Runtime Assets Snapshot (`2026-12-18`)

- **Gemini Configuration (`get_settings()`):** `LLM_PROVIDER = "gemini"`, `GEMINI_MODEL = "gemini-3.5-flash-lite"`, `GEMINI_FALLBACK_MODELS = ["gemini-flash-lite-latest", "gemini-3-flash-preview"]` (unmodified; `GEMINI_API_KEY` redacted).
- **Vector Store (`backend/vector_store/store_info.json`):** `chunk_count = 45`, `embedding_model = "FastLocalEmbedding"`, `dimension = 384`, `vocab_signature = "3cac2db2e692b69384a687ce231101de0ab67ac21658b3bfe02f69bb6e43004b"` (unmodified).
- **Full Regression Context (Executed in Part 5 Task 1):** `127/127` backend `pytest` passed (`31.88s`), `79/79` frontend Vitest passed (`15.72s`), `0` TS errors, `0` CVEs across `requirements.txt`, `requirements-ml.txt`, and `frontend` `npm audit`.

---

## 6. Step 6B Part 5 Tasks 3D & 4C Follow-Up Correction & Final Verification (`2026-12-18`)

- **Retrieval Fixes Implemented (Task 3D):** Updated [rag_pipeline.py](../../../backend/app/rag/rag_pipeline.py) (`_extract_prior_entity_anchor()`, explicit room/topic-switch preservation, and OOV unknown follow-up isolation) and [retriever.py](../../../backend/app/rag/retriever.py) (`_SPEC_OCCUPANCY_TOKENS` boosting, multi-token attribute clause anchoring in `_extract_subqueries()`, and natural `[p3_c4, p3_c5]` table-header ordering).
- **Expanded Dataset & Unit Tests (`97` Deterministic Cases):** Preserved all `85` original cases and added `12` follow-up/switch/occupancy regression cases in `backend/tests/rag_eval_dataset.json` (**`78` supported + `19` negative/refusal = `97` total** across all `22` categories: `follow_up` `10`, `hindi_devanagari` `13`, `odia_script` `12`, `english_hotel` `12`, `topic_switch` `4`, `unsupported_information` `8`, `prompt_injection` `9`, etc.), plus `test_task3d_deluxe_and_multiturn_followup_entity_anchoring()` in `backend/tests/test_rag_assistant_step3.py`.
- **Final Task 4C Verification Results (`2026-12-18`):**
  - **Full Backend Regression (`pytest`):** **`128 passed` (`29.24s`, `8` warnings)**, verifying all `97/97` deterministic RAG evaluation cases (`0` failures).
  - **Controlled Live Gemini Capacity Follow-Ups (Uncached Post-Correction Runs):**
    - `hi_deluxe_cap_final` (Hindi Devanagari Deluxe capacity follow-up): **`3514.5ms`**, `Google Gemini (gemini-3.5-flash-lite)`, pages `[3, 4, 7, 8]` (`p3_c4` #1) -> pure Hindi citing `अधिकतम 2 वयस्क (adults) और 1 बच्चा (child), यानी कुल मिलाकर अधिकतम 3 मेहमान`, `Section 2.1`, `9692229676`.
    - `or_deluxe_cap_final` (Odia script Deluxe capacity follow-up): **`2030.7ms`**, `Google Gemini (gemini-3.5-flash-lite)`, pages `[3, 4, 7, 8]` (`p3_c4` #1) -> pure Odia citing `ସର୍ବାଧିକ ୨ ଜଣ ବୟସ୍କ ଏବଂ ୧ ଜଣ ଶିଶୁ (ସର୍ବମୋଟ ୩ ଜଣ ଅତିଥି)`, `9692229676`.
    - *(Task 3D English checks also confirmed Deluxe Room `2 adults, 1 child, 3 guests` in `2203.7ms` and Luxury Suite `2 adults, up to 2 children, 4 guests` in `10796.8ms`.)*
