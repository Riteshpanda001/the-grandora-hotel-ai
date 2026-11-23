"""
Text splitter implementing recursive character chunking with overlap.
Preserves page numbers, source headers, and metadata across chunks.
"""

from typing import List, Optional
from app.rag.document_loader import Document
from app.core.logging_config import logger


class RecursiveCharacterTextSplitter:
    """
    Recursively splits text on natural boundaries:
    paragraphs (\\n\\n), lines (\\n), sentences (. ), words ( ), characters.
    """

    def __init__(
        self,
        chunk_size: int = 500,
        chunk_overlap: int = 100,
        separators: Optional[List[str]] = None,
    ):
        if chunk_overlap >= chunk_size:
            raise ValueError(f"chunk_overlap ({chunk_overlap}) must be smaller than chunk_size ({chunk_size})")

        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap
        self.separators = separators or ["\n\n", "\n", ". ", " ", ""]

    def split_text(self, text: str) -> List[str]:
        """Splits raw text string into chunks respecting chunk_size and chunk_overlap."""
        if not text:
            return []

        return self._split(text, self.separators)

    def _split(self, text: str, separators: List[str]) -> List[str]:
        """Internal recursive splitting logic."""
        final_chunks: List[str] = []
        separator = separators[-1]
        new_separators = []

        for i, sep in enumerate(separators):
            if sep == "":
                separator = ""
                break
            if sep in text:
                separator = sep
                new_separators = separators[i + 1:]
                break

        splits = text.split(separator) if separator != "" else list(text)

        current_doc: List[str] = []
        total_len = 0

        for s in splits:
            s_len = len(s) + (len(separator) if separator != "" else 0)
            if total_len + s_len > self.chunk_size:
                if total_len > 0:
                    joined = separator.join(current_doc)
                    if len(joined) > self.chunk_size and new_separators:
                        # Recurse further down with finer separators
                        deeper_chunks = self._split(joined, new_separators)
                        final_chunks.extend(deeper_chunks)
                    else:
                        final_chunks.append(joined.strip())

                    # Apply overlap: keep trailing parts
                    overlap_len = 0
                    overlap_doc = []
                    for piece in reversed(current_doc):
                        piece_len = len(piece) + len(separator)
                        if overlap_len + piece_len <= self.chunk_overlap:
                            overlap_doc.insert(0, piece)
                            overlap_len += piece_len
                        else:
                            break
                    current_doc = overlap_doc
                    total_len = overlap_len

            current_doc.append(s)
            total_len += s_len

        if current_doc:
            joined = separator.join(current_doc).strip()
            if joined:
                if len(joined) > self.chunk_size and new_separators:
                    final_chunks.extend(self._split(joined, new_separators))
                else:
                    final_chunks.append(joined)

        return [c for c in final_chunks if c.strip()]

    def split_documents(self, documents: List[Document]) -> List[Document]:
        """Splits a list of Documents into smaller chunked Documents."""
        chunked_docs: List[Document] = []
        logger.info(f"Splitting {len(documents)} documents (chunk_size={self.chunk_size}, overlap={self.chunk_overlap})...")

        for doc in documents:
            raw_chunks = self.split_text(doc.page_content)
            for idx, chunk_text in enumerate(raw_chunks):
                chunk_meta = dict(doc.metadata)
                chunk_id = f"{chunk_meta.get('source', 'doc')}_p{chunk_meta.get('page_number', 1)}_c{idx+1}"
                chunk_meta.update({
                    "chunk_id": chunk_id,
                    "chunk_index": idx + 1,
                    "chunk_total": len(raw_chunks),
                    "chunk_char_count": len(chunk_text),
                })
                chunked_docs.append(Document(page_content=chunk_text, metadata=chunk_meta))

        logger.info(f"Generated {len(chunked_docs)} chunks from {len(documents)} documents.")
        return chunked_docs
