"""
Unit tests for Vector Store and Retriever.
"""

import tempfile
from pathlib import Path
import pytest
from app.rag.document_loader import Document
from app.rag.vector_store import TheGrandoraVectorStore
from app.rag.retriever import TheGrandoraRetriever
from app.rag.embeddings import FastLocalEmbedding


@pytest.fixture
def temp_vector_store():
    """Creates a temporary isolated vector store."""
    with tempfile.TemporaryDirectory() as tmpdir:
        storage_dir = Path(tmpdir)
        embedding_model = FastLocalEmbedding(max_features=64)
        store = TheGrandoraVectorStore(embedding_model=embedding_model, storage_dir=storage_dir)

        # Populate sample docs
        docs = [
            Document(
                page_content="Check-in time is 3:00 PM and check-out time is 12:00 PM noon at The Grandora Hotel.",
                metadata={"source": "compendium.pdf", "page_number": 1, "chunk_id": "c1"}
            ),
            Document(
                page_content="The Gilded Spoon is a 3 Michelin star restaurant featuring French haute cuisine by Chef Alexandre Laurent.",
                metadata={"source": "compendium.pdf", "page_number": 2, "chunk_id": "c2"}
            ),
            Document(
                page_content="The Grandora Oasis Spa offers Himalayan hot stone massage and vitality pools on Floor 4.",
                metadata={"source": "compendium.pdf", "page_number": 3, "chunk_id": "c3"}
            ),
        ]
        store.add_documents(docs)
        yield store


def test_vector_store_add_and_count(temp_vector_store):
    """Tests adding documents and counting indexed records."""
    assert temp_vector_store.count() == 3


def test_vector_store_similarity_search(temp_vector_store):
    """Tests searching for dining query."""
    results = temp_vector_store.similarity_search("Where can I find a restaurant or dining?", k=2)
    assert len(results) > 0
    top_doc, score = results[0]
    assert "Gilded Spoon" in top_doc.page_content
    assert score > 0.0


def test_retriever_get_relevant_chunks(temp_vector_store):
    """Tests retriever source chunk wrapping and threshold filtering."""
    retriever = TheGrandoraRetriever(temp_vector_store)
    chunks = retriever.get_relevant_chunks(query="What time is check in?", top_k=2, score_threshold=0.01)

    assert len(chunks) > 0
    assert "Check-in time" in chunks[0].content
    assert chunks[0].document_name == "compendium.pdf"
    assert chunks[0].page_number == 1
