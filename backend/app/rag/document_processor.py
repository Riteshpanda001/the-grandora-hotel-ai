"""
Document normalization, deduplication, and metadata enrichment.
"""

import hashlib
from datetime import datetime
from typing import List
from app.rag.document_loader import Document
from app.core.logging_config import logger


class DocumentProcessor:
    """Pre-processes and sanitizes documents before chunking."""

    @staticmethod
    def clean_text(text: str) -> str:
        """Removes abnormal whitespace, replaces strange symbols."""
        if not text:
            return ""
        # Collapse multiple spaces and tabs
        lines = [line.strip() for line in text.split("\n")]
        # Filter empty lines while preserving paragraph boundaries
        cleaned_lines = []
        for line in lines:
            if line:
                cleaned_lines.append(line)
            elif cleaned_lines and cleaned_lines[-1] != "":
                cleaned_lines.append("")
        return "\n".join(cleaned_lines).strip()

    @classmethod
    def process(cls, documents: List[Document]) -> List[Document]:
        """Processes and enriches a list of Document instances."""
        processed_docs: List[Document] = []
        logger.info(f"Processing {len(documents)} raw documents...")

        for doc in documents:
            cleaned_content = cls.clean_text(doc.page_content)
            if not cleaned_content:
                continue

            # Compute content hash for tracking changes
            content_hash = hashlib.md5(cleaned_content.encode("utf-8")).hexdigest()

            new_meta = dict(doc.metadata)
            new_meta.update({
                "content_hash": content_hash,
                "char_length": len(cleaned_content),
                "processed_at": datetime.utcnow().isoformat(),
            })

            processed_docs.append(Document(page_content=cleaned_content, metadata=new_meta))

        logger.info(f"Successfully processed {len(processed_docs)} documents.")
        return processed_docs
