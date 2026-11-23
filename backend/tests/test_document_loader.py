"""
Unit tests for DocumentLoader and PDF text extraction.
"""

from pathlib import Path
import pytest
from app.rag.document_loader import DocumentLoader, Document
from app.utils.pdf_utils import extract_text_from_pdf, extract_pdf_metadata
from app.core.config import get_settings


def test_pdf_extraction_real_file():
    """Tests text extraction on the generated Grandora Hotel knowledge base PDF."""
    settings = get_settings()
    pdf_path = settings.RESOLVED_DOCUMENTS_DIR / "The_Grandora_Hotel_Knowledge_Base.pdf"
    assert pdf_path.exists(), f"PDF document not found at {pdf_path}"

    pages = extract_text_from_pdf(pdf_path)
    assert len(pages) > 0, "PDF pages should not be empty"

    # Verify key knowledge base sections appear in extracted text
    combined_text = " ".join(p["text"] for p in pages)
    assert "Grandora Hotel" in combined_text
    assert "Check-in" in combined_text or "check-in" in combined_text
    assert "Deluxe Room" in combined_text or "Executive Suite" in combined_text


def test_pdf_metadata():
    """Tests metadata extraction from the PDF."""
    settings = get_settings()
    pdf_path = settings.RESOLVED_DOCUMENTS_DIR / "The_Grandora_Hotel_Knowledge_Base.pdf"
    meta = extract_pdf_metadata(pdf_path)

    assert meta["file_name"] == "The_Grandora_Hotel_Knowledge_Base.pdf"
    assert meta["page_count"] >= 1
    assert meta["file_size_bytes"] > 0


def test_document_loader_loads_directory():
    """Tests that DocumentLoader reads supported documents from the documents directory."""
    settings = get_settings()
    loader = DocumentLoader(settings.RESOLVED_DOCUMENTS_DIR)
    docs = loader.load_directory()

    assert len(docs) > 0, "Should load at least one document from directory"
    for doc in docs:
        assert isinstance(doc, Document)
        assert len(doc.page_content) > 0
        assert "source" in doc.metadata
        assert "page_number" in doc.metadata


def test_document_loader_handles_nonexistent_file():
    """Tests that loading a non-existent file raises FileNotFoundError."""
    loader = DocumentLoader()
    with pytest.raises(FileNotFoundError):
        loader.load_file("non_existent_file.pdf")
