"""
Persistent Vector Store implementation for The Grandora Hotel.
Stores chunk metadata in JSON and normalized vectors in NumPy array.
Includes atomic writes, content-hash deduplication, TF-IDF corpus consistency,
dimension/metadata validation, and non-destructive index rebuilding.
"""

import hashlib
import json
import os
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Tuple, Optional
import numpy as np

from app.rag.document_loader import Document
from app.rag.embeddings import BaseEmbedding, get_embedding_model, FastLocalEmbedding
from app.core.config import get_settings
from app.core.logging_config import logger


class TheGrandoraVectorStore:
    """
    Persistent vector store with cosine similarity matching, atomic persistence,
    deduplication, non-destructive index replacement, and corruption recovery guards.
    """

    def __init__(
        self,
        embedding_model: Optional[BaseEmbedding] = None,
        storage_dir: Optional[Path] = None,
    ):
        settings = get_settings()
        self.embedding_model = embedding_model or get_embedding_model()
        self.storage_dir = Path(storage_dir) if storage_dir else settings.RESOLVED_VECTOR_STORE_DIR
        self.storage_dir.mkdir(parents=True, exist_ok=True)

        self.metadata_file = self.storage_dir / "grandora_index.json"
        self.embeddings_file = self.storage_dir / "grandora_embeddings.npy"
        self.info_file = self.storage_dir / "store_info.json"

        self._lock = threading.RLock()
        self.documents: List[Document] = []
        self.embeddings: Optional[np.ndarray] = None
        self._vocab_signature: Optional[str] = None

        self.load()

    def count(self) -> int:
        """Returns total number of chunks currently indexed."""
        with self._lock:
            return len(self.documents)

    def is_ready(self) -> bool:
        """Verifies documents, embeddings matrix shape, dimension, and numeric validity."""
        with self._lock:
            if not self.documents or self.embeddings is None:
                return False
            if self.embeddings.ndim != 2:
                return False
            if self.embeddings.shape[0] != len(self.documents):
                return False
            if self.embeddings.shape[1] != self.embedding_model.dimension:
                return False
            if np.isnan(self.embeddings).any() or np.isinf(self.embeddings).any():
                return False
            return True

    @staticmethod
    def _content_signature(text: str) -> str:
        return hashlib.sha256(" ".join(text.split()).encode("utf-8")).hexdigest()

    @staticmethod
    def _deduplicate_docs(
        docs: List[Document],
        existing_docs: Optional[List[Document]] = None,
    ) -> List[Document]:
        seen_ids = {
            d.metadata.get("chunk_id")
            for d in (existing_docs or [])
            if d.metadata.get("chunk_id")
        }
        seen_sigs = {
            TheGrandoraVectorStore._content_signature(d.page_content)
            for d in (existing_docs or [])
        }
        unique_docs: List[Document] = []
        for d in docs:
            cid = d.metadata.get("chunk_id")
            sig = TheGrandoraVectorStore._content_signature(d.page_content)
            if (cid and cid in seen_ids) or sig in seen_sigs:
                continue
            unique_docs.append(d)
            if cid:
                seen_ids.add(cid)
            seen_sigs.add(sig)
        return unique_docs

    def _embed_and_normalize(self, texts: List[str]) -> np.ndarray:
        """Embeds texts, validates matrix shape/dimension, sanitizes NaNs, and L2-normalizes."""
        if not texts:
            return np.empty((0, self.embedding_model.dimension), dtype=np.float32)

        raw = self.embedding_model.embed_documents(texts)
        matrix = np.array(raw, dtype=np.float32)

        if matrix.ndim != 2 or matrix.shape[0] != len(texts):
            raise ValueError("Embedding model returned invalid vector matrix shape.")
        if matrix.shape[1] != self.embedding_model.dimension:
            raise ValueError(
                f"Embedding dimension mismatch: got {matrix.shape[1]}, expected {self.embedding_model.dimension}."
            )

        matrix = np.nan_to_num(matrix, nan=0.0, posinf=0.0, neginf=0.0)
        norms = np.linalg.norm(matrix, axis=1, keepdims=True)
        norms[norms == 0] = 1e-10
        return matrix / norms

    def add_documents(self, docs: List[Document]) -> int:
        """
        Embeds and indexes document chunks with deduplication.
        When using FastLocalEmbedding incrementally, refits TF-IDF across the full corpus
        and rebuilds all vectors in-memory first so stored vectors and queries share identical IDF weights.
        """
        if not docs:
            return 0

        with self._lock:
            unique_docs = self._deduplicate_docs(docs, existing_docs=self.documents)
            if not unique_docs:
                logger.info("All provided documents are already indexed (duplicates filtered).")
                return 0

            logger.info(f"Adding {len(unique_docs)} unique document chunks to vector store...")

            if isinstance(self.embedding_model, FastLocalEmbedding):
                combined_docs = list(self.documents) + unique_docs
                combined_texts = [d.page_content for d in combined_docs]
                self.embedding_model.fit(combined_texts, force=True)
                rebuilt_embeddings = self._embed_and_normalize(combined_texts)

                self.documents = combined_docs
                self.embeddings = rebuilt_embeddings
                self._vocab_signature = self.embedding_model.corpus_signature
            else:
                texts = [doc.page_content for doc in unique_docs]
                new_embeddings = self._embed_and_normalize(texts)

                if self.embeddings is None or len(self.documents) == 0:
                    self.embeddings = new_embeddings
                    self.documents = list(unique_docs)
                elif self.embeddings.shape[1] != new_embeddings.shape[1]:
                    raise ValueError("Incompatible embedding dimensions encountered during incremental add.")
                else:
                    self.embeddings = np.vstack([self.embeddings, new_embeddings])
                    self.documents.extend(unique_docs)

            self.save()
            logger.info(f"Vector store now holds {len(self.documents)} total chunks.")
            return len(unique_docs)

    def replace_all(self, docs: List[Document]) -> int:
        """
        Safely rebuilds the entire index in memory before replacing the active index on disk.
        If deduplication produces zero documents or embedding fails, the existing working index is preserved.
        """
        if not docs:
            raise ValueError("Cannot replace vector index with empty document list.")

        unique_docs = self._deduplicate_docs(docs)
        if not unique_docs:
            raise ValueError("Deduplication yielded zero chunks; preserving existing index.")

        with self._lock:
            texts = [d.page_content for d in unique_docs]
            if isinstance(self.embedding_model, FastLocalEmbedding):
                self.embedding_model.fit(texts, force=True)
                vocab_sig = self.embedding_model.corpus_signature
            else:
                vocab_sig = None

            # Compute new embeddings BEFORE mutating self.documents / self.embeddings / disk files
            new_embeddings = self._embed_and_normalize(texts)

            self.documents = list(unique_docs)
            self.embeddings = new_embeddings
            self._vocab_signature = vocab_sig
            self.save()
            logger.info(f"Safely rebuilt vector store with {len(self.documents)} chunks.")
            return len(self.documents)

    def similarity_search(
        self,
        query: str,
        k: int = 4,
        score_threshold: float = 0.0,
    ) -> List[Tuple[Document, float]]:
        """Executes cosine similarity search against query and returns ranked (Document, score) tuples."""
        with self._lock:
            if not self.is_ready() or self.embeddings is None:
                logger.warning("Similarity search called on empty or unready vector store.")
                return []

            query_vec = np.array(self.embedding_model.embed_query(query), dtype=np.float32)
            query_vec = np.nan_to_num(query_vec, nan=0.0, posinf=0.0, neginf=0.0)
            q_norm = np.linalg.norm(query_vec)
            if q_norm > 0:
                query_vec = query_vec / q_norm

            if query_vec.shape[0] != self.embeddings.shape[1]:
                logger.warning(
                    f"Query vector dimension ({query_vec.shape[0]}) does not match index dimension ({self.embeddings.shape[1]})."
                )
                return []

            scores = np.dot(self.embeddings, query_vec)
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
        """Atomically persists documents, vectors, and model/vocabulary metadata to disk."""
        with self._lock:
            try:
                serialized_docs = [
                    {"page_content": d.page_content, "metadata": d.metadata}
                    for d in self.documents
                ]
                tmp_meta = self.metadata_file.with_suffix(".json.tmp")
                tmp_meta.write_text(json.dumps(serialized_docs, ensure_ascii=False, indent=2), encoding="utf-8")
                os.replace(tmp_meta, self.metadata_file)

                if self.embeddings is not None:
                    tmp_emb = self.storage_dir / "grandora_embeddings.tmp.npy"
                    with open(tmp_emb, "wb") as f:
                        np.save(f, self.embeddings)
                    os.replace(tmp_emb, self.embeddings_file)

                info: Dict[str, Any] = {
                    "chunk_count": len(self.documents),
                    "embedding_model": type(self.embedding_model).__name__,
                    "dimension": int(self.embeddings.shape[1]) if self.embeddings is not None else 0,
                    "last_indexed_at": datetime.now(timezone.utc).isoformat(),
                }
                if isinstance(self.embedding_model, FastLocalEmbedding):
                    info["vocab_signature"] = (
                        self._vocab_signature
                        or FastLocalEmbedding.compute_corpus_signature([d.page_content for d in self.documents])
                    )

                tmp_info = self.info_file.with_suffix(".json.tmp")
                tmp_info.write_text(json.dumps(info, indent=2), encoding="utf-8")
                os.replace(tmp_info, self.info_file)

                logger.info(f"Vector store persisted ({len(self.documents)} chunks) to {self.storage_dir}")
            except Exception as e:
                logger.error(f"Failed to persist vector store: {e}", exc_info=True)

    def _validate_info_metadata(self, chunk_count: int, vector_dim: int) -> Dict[str, Any]:
        """Validates persisted store_info.json against loaded documents and vectors."""
        if not self.info_file.exists():
            return {}
        raw = json.loads(self.info_file.read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            raise ValueError("store_info.json is not a valid JSON object.")

        if "chunk_count" in raw and int(raw["chunk_count"]) != chunk_count:
            raise ValueError(
                f"store_info chunk_count ({raw['chunk_count']}) differs from index ({chunk_count})."
            )
        if "dimension" in raw and chunk_count > 0 and int(raw["dimension"]) != vector_dim:
            raise ValueError(
                f"store_info dimension ({raw['dimension']}) differs from embeddings ({vector_dim})."
            )
        saved_model = raw.get("embedding_model")
        current_model = type(self.embedding_model).__name__
        if saved_model and saved_model != current_model:
            raise ValueError(
                f"Persisted index uses embedding model '{saved_model}', expected '{current_model}'."
            )
        return raw

    def load(self) -> bool:
        """Loads index from disk with metadata, dimension, row-count, and TF-IDF consistency checks."""
        with self._lock:
            if not self.metadata_file.exists() or not self.embeddings_file.exists():
                return False

            try:
                serialized_docs = json.loads(self.metadata_file.read_text(encoding="utf-8"))
                if not isinstance(serialized_docs, list):
                    raise ValueError("Metadata index is not a valid JSON list.")

                loaded_embeddings = np.load(str(self.embeddings_file), allow_pickle=False)
                if loaded_embeddings.ndim != 2:
                    raise ValueError("Embeddings array is not 2-dimensional.")

                if len(serialized_docs) != loaded_embeddings.shape[0]:
                    raise ValueError(
                        f"Index length mismatch: {len(serialized_docs)} docs vs {loaded_embeddings.shape[0]} vectors."
                    )

                if loaded_embeddings.shape[1] != self.embedding_model.dimension:
                    logger.warning(
                        f"Cached index dimension ({loaded_embeddings.shape[1]}) differs from current model dimension "
                        f"({self.embedding_model.dimension}). Clearing stale cache."
                    )
                    self.clear()
                    return False

                if np.isnan(loaded_embeddings).any() or np.isinf(loaded_embeddings).any():
                    raise ValueError("Embeddings matrix contains corrupted NaN/Inf values.")

                info = self._validate_info_metadata(
                    chunk_count=len(serialized_docs),
                    vector_dim=int(loaded_embeddings.shape[1]),
                )

                docs = [
                    Document(page_content=item["page_content"], metadata=item["metadata"])
                    for item in serialized_docs
                ]

                self.documents = docs
                self.embeddings = loaded_embeddings

                if isinstance(self.embedding_model, FastLocalEmbedding) and docs:
                    texts = [d.page_content for d in docs]
                    expected_sig = FastLocalEmbedding.compute_corpus_signature(texts)
                    self.embedding_model.fit(texts, force=True)
                    self._vocab_signature = expected_sig

                    saved_sig = info.get("vocab_signature")
                    if saved_sig != expected_sig:
                        logger.info(
                            "Syncing persisted TF-IDF vectors with current fitted vocabulary signature..."
                        )
                        self.embeddings = self._embed_and_normalize(texts)
                        self.save()

                logger.info(f"Loaded {len(self.documents)} chunks from vector store cache.")
                return True
            except Exception as e:
                logger.warning(f"Vector store index appears corrupted or incompatible ({e}). Resetting safely.")
                self.clear()
                return False

    def clear(self) -> None:
        """Clears all in-memory chunks and deletes on-disk index files."""
        with self._lock:
            self.documents = []
            self.embeddings = None
            self._vocab_signature = None
            for p in [self.metadata_file, self.embeddings_file, self.info_file]:
                if p.exists():
                    try:
                        p.unlink()
                    except Exception:
                        pass
            logger.info("Vector store index cleared.")

    def get_store_info(self) -> Dict[str, Any]:
        """Returns non-sensitive vector store metadata from store_info.json and live state."""
        with self._lock:
            saved: Dict[str, Any] = {}
            if self.info_file.exists():
                try:
                    raw = json.loads(self.info_file.read_text(encoding="utf-8"))
                    if isinstance(raw, dict):
                        saved = raw
                except Exception:
                    saved = {}

            return {
                "active": self.is_ready(),
                "total_chunks": len(self.documents),
                "dimension": int(self.embedding_model.dimension),
                "embedding_model_class": type(self.embedding_model).__name__,
                "last_indexed_at": saved.get("last_indexed_at"),
                "metadata_consistent": self.is_ready() if len(self.documents) > 0 else False,
            }

    def get_indexed_documents_summary(self) -> Dict[str, Dict[str, Any]]:
        """Aggregates sanitized per-document chunk statistics from indexed chunks (without OS paths)."""
        with self._lock:
            summary: Dict[str, Dict[str, Any]] = {}
            for doc in self.documents:
                meta = doc.metadata or {}
                raw_source = str(meta.get("source") or "unknown")
                filename = Path(raw_source).name or "unknown"
                entry = summary.setdefault(
                    filename,
                    {
                        "filename": filename,
                        "title": str(meta.get("title") or Path(filename).stem),
                        "file_type": str(meta.get("file_type") or Path(filename).suffix.lstrip(".") or "unknown"),
                        "total_pages": meta.get("total_pages"),
                        "indexed_chunks": 0,
                    },
                )
                entry["indexed_chunks"] += 1
                if entry["total_pages"] is None and meta.get("total_pages") is not None:
                    entry["total_pages"] = meta.get("total_pages")
            return summary
