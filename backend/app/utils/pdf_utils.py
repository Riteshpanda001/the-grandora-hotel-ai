"""
PDF processing utilities using pypdf.
Extracts page-by-page text, cleans formatting artifacts, and reads metadata.
"""

from pathlib import Path
from typing import List, Dict, Any, Union
import pypdf
from app.core.logging_config import logger


def extract_text_from_pdf(pdf_path: Union[str, Path]) -> List[Dict[str, Any]]:
    """
    Extracts text page-by-page from a PDF file.
    Returns a list of dictionaries containing page number (1-based) and cleaned text.
    """
    path = Path(pdf_path)
    if not path.exists():
        raise FileNotFoundError(f"PDF file not found: {path}")

    pages_data: List[Dict[str, Any]] = []

    try:
        reader = pypdf.PdfReader(str(path))
        num_pages = len(reader.pages)
        logger.info(f"Extracting text from '{path.name}' ({num_pages} pages)")

        for index, page in enumerate(reader.pages):
            page_text = page.extract_text() or ""
            # Clean up linebreaks and strange characters
            cleaned_text = normalize_text(page_text)
            if cleaned_text.strip():
                pages_data.append({
                    "page_number": index + 1,
                    "text": cleaned_text,
                    "char_count": len(cleaned_text),
                })

        logger.info(f"Successfully extracted {len(pages_data)} non-empty pages from '{path.name}'")
        return pages_data

    except Exception as e:
        logger.error(f"Error reading PDF '{path}': {e}", exc_info=True)
        raise RuntimeError(f"Failed to extract text from PDF '{path.name}': {e}") from e


def extract_pdf_metadata(pdf_path: Union[str, Path]) -> Dict[str, Any]:
    """Extracts standard PDF metadata (author, title, creation date, page count)."""
    path = Path(pdf_path)
    if not path.exists():
        return {}

    try:
        reader = pypdf.PdfReader(str(path))
        info = reader.metadata or {}
        return {
            "title": info.get("/Title") or path.stem,
            "author": info.get("/Author") or "The Grandora Hotel",
            "page_count": len(reader.pages),
            "file_name": path.name,
            "file_size_bytes": path.stat().st_size,
        }
    except Exception as e:
        logger.warning(f"Could not read metadata from '{path}': {e}")
        return {
            "title": path.stem,
            "author": "Unknown",
            "page_count": 0,
            "file_name": path.name,
        }


def normalize_text(text: str) -> str:
    """Normalizes whitespace, fixes PDF font symbol artifacts, line wraps, and quotes."""
    if not text:
        return ""
    import re
    # Replace non-breaking spaces and exotic quotes
    text = text.replace("\u00a0", " ").replace("\u2019", "'").replace("\u2018", "'")
    text = text.replace("\u201c", '"').replace("\u201d", '"').replace("\r\n", "\n").replace("\r", "\n")
    # Repair ReportLab Helvetica missing Rupee glyph artifact (■3,000 -> INR 3,000)
    text = re.sub(r"\u25a0\s*(\d)", r"INR \1", text)
    # Collapse horizontal multi-spaces/tabs
    text = re.sub(r"[ \t]+", " ", text)

    # Strip trailing whitespace on lines
    lines = [line.strip() for line in text.split("\n")]
    # Remove consecutive empty lines
    cleaned_lines = []
    prev_empty = False
    for line in lines:
        if not line:
            if not prev_empty:
                cleaned_lines.append("")
                prev_empty = True
        else:
            cleaned_lines.append(line)
            prev_empty = False

    return "\n".join(cleaned_lines).strip()
