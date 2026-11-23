"""
Persistent Vector Store implementation for The Grandora Hotel.
Stores chunk metadata in JSON and normalized vectors in NumPy array.
Includes embedding dimension consistency verification and empty-store guardrails.
"""

import json
from pathlib import Path
from typing import List, Tuple, Optional, Dict, Any
import numpy as np
from app.rag.document_loader import Document
from app.rag.embeddings import BaseEmbedding, get_embedding_model, FastLocalEmbedding
from app.core.config import get_settings
from app.core.logging_config import logger


class TheGrandoraVectorStore:
    """
    Persistent vector store with cosine similarity matching and embedding model consistency guards.
    """

    def __init__(
        self,
        embedding_model: Optional[BaseEmbedding] = None,
        storage_dir: Optional[Path] = None
    ):
        settings = get_settings()
        self.embedding_model = embedding_model or get_embedding_model()
        self.storage_dir = storage_dir or settings.RESOLVED_VECTOR_STORE_DIR
        self.storage_dir.mkdir(parents=True, exist_ok=True)

        self.metadata_file = self.storage_dir / "grandora_index.json"
        self.embeddings_file = self.storage_dir / "grandora_embeddings.npy"
        self.info_file = self.storage_dir / "store_info.json"

        self.documents: List[Document] = []
        self.embeddings: Optional[np.ndarray] = None

        # Auto-load existing index if present
        self.load()

    def count(self) -> int:
        """Returns total number of chunks currently indexed."""
        return len(self.documents)

    def add_documents(self, docs: List[Document]) -> int:
        """Embeds and indexes document chunks with deduplication."""
        if not docs:
            return 0

        # Filter duplicates based on chunk_id and content
        existing_ids = {d.metadata.get("chunk_id") for d in self.documents if d.metadata.get("chunk_id")}
        unique_docs = []
        for d in docs:
            cid = d.metadata.get("chunk_id")
            if cid and cid in existing_ids:
                continue
            unique_docs.append(d)
            if cid:
                existing_ids.add(cid)

        if not unique_docs:
            logger.info("All provided documents are already indexed (duplicates filtered).")
            return 0

        logger.info(f"Adding {len(unique_docs)} unique document chunks to vector store...")
        texts = [doc.page_content for doc in unique_docs]

        # Fit FastLocalEmbedding if applicable
        if isinstance(self.embedding_model, FastLocalEmbedding):
            all_texts = [d.page_content for d in self.documents] + texts
            self.embedding_model.fit_if_needed(all_texts)

        new_embeddings_list = self.embedding_model.embed_documents(texts)
        new_embeddings = np.array(new_embeddings_list, dtype=np.float32)

        # Dimension validation
        if new_embeddings.shape[1] != self.embedding_model.dimension:
            logger.warning(
                f"Embedding dimension mismatch: got {new_embeddings.shape[1]}, expected {self.embedding_model.dimension}"
            )

        # Normalize vectors for cosine similarity
        norms = np.linalg.norm(new_embeddings, axis=1, keepdims=True)
        norms[norms == 0] = 1e-10
        new_embeddings = new_embeddings / norms

        if self.embeddings is None or len(self.documents) == 0:
            self.embeddings = new_embeddings
            self.documents = list(unique_docs)
        else:
            if self.embeddings.shape[1] != new_embeddings.shape[1]:
                logger.warning("Incompatible embedding dimensions encountered. Resetting index.")
                self.clear()
                self.embeddings = new_embeddings
                self.documents = list(unique_docs)
            else:
                self.embeddings = np.vstack([self.embeddings, new_embeddings])
                self.documents.extend(unique_docs)

        # Persist updated index
        self.save()
        logger.info(f"Vector store now holds {len(self.documents)} total chunks.")
        return len(unique_docs)

    def similarity_search(
        self,
        query: str,
        k: int = 4,
        score_threshold: float = 0.0
    ) -> List[Tuple[Document, float]]:
        """
        Executes cosine similarity search against query.
        Returns list of (Document, score) tuples sorted by relevance.
        """
        if not self.documents or self.embeddings is None or len(self.embeddings) == 0:
            logger.warning("Similarity search called on empty vector store.")
            return []

        query_vec = np.array(self.embedding_model.embed_query(query), dtype=np.float32)
        q_norm = np.linalg.norm(query_vec)
        if q_norm > 0:
            query_vec = query_vec / q_norm

        # Check dimension compatibility
        if query_vec.shape[0] != self.embeddings.shape[1]:
            logger.warning(
                f"Query vector dimension ({query_vec.shape[0]}) does not match index dimension ({self.embeddings.shape[1]})."
            )
            return []

        # Cosine similarity via dot product
        scores = np.dot(self.embeddings, query_vec)

        # Rank indices
        top_k = min(k, len(self.documents))
        best_indices = np.argsort(scores)[::-1]

        results: List[Tuple[Document, float]] = []
        for idx in best_indices:
            score = float(scores[idx])
            if score >= score_threshold:
                results.append((self.documents[idx], score))
            if len(results) >= top_k:
                break

        return results

    def save(self) -> None:
        """Persists documents, vectors, and model metadata to disk."""
        try:
            serialized_docs = [
                {
                    "page_content": d.page_content,
                    "metadata": d.metadata
                }
                for d in self.documents
            ]
            with open(self.metadata_file, "w", encoding="utf-8") as f:
                json.dump(serialized_docs, f, ensure_ascii=False, indent=2)

            if self.embeddings is not None:
                np.save(str(self.embeddings_file), self.embeddings)

            # Store consistency metadata
            info = {
                "chunk_count": len(self.documents),
                "embedding_model": type(self.embedding_model).__name__,
                "dimension": self.embeddings.shape[1] if self.embeddings is not None else 0,
            }
            with open(self.info_file, "w", encoding="utf-8") as f:
                json.dump(info, f, indent=2)

            logger.info(f"Vector store persisted ({len(self.documents)} chunks) to {self.storage_dir}")
        except Exception as e:
            logger.error(f"Failed to persist vector store: {e}", exc_info=True)

    def load(self) -> bool:
        """Loads index from disk with dimension consistency verification."""
        if not self.metadata_file.exists() or not self.embeddings_file.exists():
            return False

        try:
            with open(self.metadata_file, "r", encoding="utf-8") as f:
                serialized_docs = json.load(f)

            loaded_embeddings = np.load(str(self.embeddings_file))

            # Verify dimension consistency
            if loaded_embeddings.shape[1] != self.embedding_model.dimension:
                logger.warning(
                    f"Cached index dimension ({loaded_embeddings.shape[1]}) differs from current model dimension ({self.embedding_model.dimension})."
                    " Invalidating outdated cache for safe re-indexing."
                )
                self.clear()
                return False

            self.documents = [
                Document(page_content=item["page_content"], metadata=item["metadata"])
                for item in serialized_docs
            ]
            self.embeddings = loaded_embeddings

            if isinstance(self.embedding_model, FastLocalEmbedding):
                self.embedding_model.fit_if_needed([d.page_content for d in self.documents])

            logger.info(f"Loaded {len(self.documents)} chunks from vector store cache at {self.storage_dir}")
            return True
        except Exception as e:
            logger.warning(f"Could not load cached vector store: {e}")
            self.documents = []
            self.embeddings = None
            return False

    def clear(self) -> None:
        """Clears all in-memory chunks and deletes on-disk index files."""
        self.documents = []
        self.embeddings = None
        for p in [self.metadata_file, self.embeddings_file, self.info_file]:
            if p.exists():
                p.unlink()
        logger.info("Vector store index cleared.")
