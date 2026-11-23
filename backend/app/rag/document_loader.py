"""
Document loader for PDF, text, and markdown files.
Produces unified Document objects with rich metadata.
"""

from dataclasses import dataclass, field
from pathlib import Path
from typing import List, Dict, Any, Union, Optional
from app.core.logging_config import logger
from app.utils.pdf_utils import extract_text_from_pdf, extract_pdf_metadata


@dataclass
class Document:
    """Represents a loaded piece of content with associated metadata."""
    page_content: str
    metadata: Dict[str, Any] = field(default_factory=dict)

    @property
    def source(self) -> str:
        return self.metadata.get("source", "unknown")

    @property
    def page(self) -> Optional[int]:
        return self.metadata.get("page_number")


class DocumentLoader:
    """Loads documents from files or directories."""

    SUPPORTED_EXTENSIONS = {".pdf", ".txt", ".md"}

    def __init__(self, directory_path: Optional[Union[str, Path]] = None):
        self.directory_path = Path(directory_path) if directory_path else None

    def load_file(self, file_path: Union[str, Path]) -> List[Document]:
        """Loads a single file and converts it into Document objects."""
        path = Path(file_path)
        if not path.exists():
            raise FileNotFoundError(f"File not found: {path}")

        suffix = path.suffix.lower()
        if suffix not in self.SUPPORTED_EXTENSIONS:
            logger.warning(f"Skipping unsupported file type: {path.name}")
            return []

        logger.info(f"Loading document: {path.name}")

        if suffix == ".pdf":
            return self._load_pdf(path)
        elif suffix in {".txt", ".md"}:
            return self._load_text(path)

        return []

    def _load_pdf(self, path: Path) -> List[Document]:
        """Loads PDF pages using pdf_utils."""
        meta = extract_pdf_metadata(path)
        pages = extract_text_from_pdf(path)
        documents = []

        for p in pages:
            doc_meta = {
                "source": path.name,
                "file_path": str(path),
                "file_type": "pdf",
                "page_number": p["page_number"],
                "total_pages": meta.get("page_count", len(pages)),
                "title": meta.get("title", path.stem),
            }
            documents.append(Document(page_content=p["text"], metadata=doc_meta))

        return documents

    def _load_text(self, path: Path) -> List[Document]:
        """Loads standard plain text or markdown files."""
        try:
            content = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            content = path.read_text(encoding="latin-1")

        doc_meta = {
            "source": path.name,
            "file_path": str(path),
            "file_type": path.suffix.lstrip("."),
            "page_number": 1,
            "total_pages": 1,
            "title": path.stem,
        }
        return [Document(page_content=content, metadata=doc_meta)]

    def load_directory(self, dir_path: Optional[Union[str, Path]] = None) -> List[Document]:
        """Scans a directory and loads all supported documents."""
        target_dir = Path(dir_path) if dir_path else self.directory_path
        if not target_dir or not target_dir.exists():
            logger.warning(f"Directory does not exist: {target_dir}")
            return []

        all_docs: List[Document] = []
        for file_path in target_dir.iterdir():
            if file_path.is_file() and file_path.suffix.lower() in self.SUPPORTED_EXTENSIONS:
                try:
                    docs = self.load_file(file_path)
                    all_docs.extend(docs)
                except Exception as e:
                    logger.error(f"Failed to load {file_path.name}: {e}")

        logger.info(f"Total documents loaded from '{target_dir}': {len(all_docs)}")
        return all_docs
