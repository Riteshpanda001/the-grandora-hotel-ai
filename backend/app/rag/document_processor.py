"""
Document normalization, deduplication, and metadata enrichment.
"""

import hashlib
import re
from datetime import datetime, timezone
from typing import List
from app.rag.document_loader import Document
from app.core.logging_config import logger


class DocumentProcessor:
    """Pre-processes and sanitizes documents before chunking."""

    @staticmethod
    def clean_text(text: str) -> str:
        """Removes abnormal whitespace and normalizes currency/glyph artifacts."""
        if not text:
            return ""
        cleaned = re.sub(r"\u25a0\s*(\d)", r"INR \1", text)
        cleaned = re.sub(r"[ \t]+", " ", cleaned)
        lines = [line.strip() for line in cleaned.split("\n")]
        cleaned_lines = []
        for line in lines:
            if line:
                cleaned_lines.append(line)
            elif cleaned_lines and cleaned_lines[-1] != "":
                cleaned_lines.append("")
        return "\n".join(cleaned_lines).strip()

    @classmethod
    def process(cls, documents: List[Document]) -> List[Document]:
        """Processes, deduplicates identical pages, and enriches Document instances."""
        processed_docs: List[Document] = []
        seen_hashes = set()
        logger.info(f"Processing {len(documents)} raw documents...")

        for doc in documents:
            cleaned_content = cls.clean_text(doc.page_content)
            if not cleaned_content:
                continue

            content_hash = hashlib.sha256(cleaned_content.encode("utf-8")).hexdigest()
            dedup_key = f"{doc.metadata.get('source', '')}:{doc.metadata.get('page_number', 1)}:{content_hash}"
            if dedup_key in seen_hashes:
                continue
            seen_hashes.add(dedup_key)

            new_meta = dict(doc.metadata)
            new_meta.update({
                "content_hash": content_hash,
                "char_length": len(cleaned_content),
                "processed_at": datetime.now(timezone.utc).isoformat(),
            })

            processed_docs.append(Document(page_content=cleaned_content, metadata=new_meta))

        logger.info(f"Successfully processed {len(processed_docs)} documents.")
        return processed_docs
