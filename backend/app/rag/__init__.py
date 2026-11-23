"""RAG (Retrieval-Augmented Generation) package for The Grandora Hotel."""
from app.rag.document_loader import Document, DocumentLoader
from app.rag.document_processor import DocumentProcessor
from app.rag.text_splitter import RecursiveCharacterTextSplitter
from app.rag.embeddings import get_embedding_model, BaseEmbedding
from app.rag.vector_store import TheGrandoraVectorStore
from app.rag.retriever import TheGrandoraRetriever
from app.rag.prompt_template import CONCIERGE_SYSTEM_PROMPT, build_concierge_prompt
from app.rag.rag_pipeline import RAGPipeline

__all__ = [
    "Document",
    "DocumentLoader",
    "DocumentProcessor",
    "RecursiveCharacterTextSplitter",
    "get_embedding_model",
    "BaseEmbedding",
    "TheGrandoraVectorStore",
    "TheGrandoraRetriever",
    "CONCIERGE_SYSTEM_PROMPT",
    "build_concierge_prompt",
    "RAGPipeline",
]
