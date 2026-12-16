"""
Embeddings interface and providers for The Grandora Hotel RAG.
Supports Local Sentence-Transformers, Fast TF-IDF / Subword embedding fallback,
OpenAI Embeddings, and Google Gemini Embeddings.
"""

from abc import ABC, abstractmethod
import hashlib
import threading
from typing import Dict, List, Optional
import numpy as np
from app.core.config import get_settings
from app.core.logging_config import logger


class BaseEmbedding(ABC):
    """Abstract base class for text embedding models."""

    @abstractmethod
    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        """Embeds a list of document strings."""
        pass

    @abstractmethod
    def embed_query(self, text: str) -> List[float]:
        """Embeds a single query string."""
        pass

    @property
    @abstractmethod
    def dimension(self) -> int:
        """Embedding vector dimension."""
        pass


class FastLocalEmbedding(BaseEmbedding):
    """
    Lightweight, high-speed, local subword and word n-gram TF-IDF embedding vectorizer.
    Requires no GPU, no network downloads, and runs with sub-millisecond latency.
    """

    def __init__(self, max_features: int = 384):
        self._max_features = max_features
        self._fitted = False
        self._corpus_signature: Optional[str] = None
        self._vectorizer = self._create_vectorizer()

    def _create_vectorizer(self):
        from sklearn.feature_extraction.text import TfidfVectorizer
        return TfidfVectorizer(
            analyzer="char_wb",
            ngram_range=(3, 5),
            max_features=self._max_features,
            norm="l2",
            sublinear_tf=True,
        )

    @property
    def dimension(self) -> int:
        return self._max_features

    @property
    def is_fitted(self) -> bool:
        return self._fitted

    @property
    def corpus_signature(self) -> Optional[str]:
        return self._corpus_signature

    @staticmethod
    def compute_corpus_signature(texts: List[str]) -> str:
        """Computes a deterministic digest for the ordered corpus used to fit TF-IDF."""
        return hashlib.sha256("\n".join(texts).encode("utf-8")).hexdigest()

    def fit(self, texts: List[str], force: bool = False) -> bool:
        """
        Fits (or refits when force=True) TF-IDF vocabulary & IDF weights on the full corpus.
        Returns True if the vectorizer was fitted/refitted during this call.
        """
        if not texts:
            return False
        sig = self.compute_corpus_signature(texts)
        if not force and self._fitted:
            return False
        if self._fitted and self._corpus_signature == sig:
            return False

        self._vectorizer = self._create_vectorizer()
        self._vectorizer.fit(texts)
        self._fitted = True
        self._corpus_signature = sig
        return True

    def fit_if_needed(self, texts: List[str]) -> None:
        """Fits vocabulary on corpus if not already fitted."""
        self.fit(texts, force=False)

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        if not texts:
            return []
        if not self._fitted:
            self.fit(texts, force=True)
        try:
            mat = self._vectorizer.transform(texts).toarray()
            # If fewer than max_features, pad with zeros
            if mat.shape[1] < self._max_features:
                pad = np.zeros((mat.shape[0], self._max_features - mat.shape[1]))
                mat = np.hstack([mat, pad])
            return mat.tolist()
        except Exception as e:
            logger.warning(f"TF-IDF transform fallback: {e}")
            return [self._hash_fallback(t) for t in texts]

    def embed_query(self, text: str) -> List[float]:
        if not self._fitted:
            return self._hash_fallback(text)
        mat = self._vectorizer.transform([text]).toarray()
        if mat.shape[1] < self._max_features:
            pad = np.zeros((1, self._max_features - mat.shape[1]))
            mat = np.hstack([mat, pad])
        vec = mat[0]
        norm = np.linalg.norm(vec)
        if norm > 0:
            vec = vec / norm
        return vec.tolist()

    def _hash_fallback(self, text: str) -> List[float]:
        """Deterministic CRC32 hashing fallback if vectorizer is not yet fitted."""
        import zlib
        vec = np.zeros(self._max_features, dtype=np.float32)
        words = text.lower().split()
        if not words:
            return vec.tolist()
        for w in words:
            h = zlib.crc32(w.encode("utf-8")) % self._max_features
            vec[h] += 1.0
        norm = np.linalg.norm(vec)
        if norm > 0:
            vec = vec / norm
        return vec.tolist()


class SentenceTransformerEmbedding(BaseEmbedding):
    """Local Sentence Transformers embeddings (e.g. all-MiniLM-L6-v2)."""

    def __init__(self, model_name: str = "all-MiniLM-L6-v2"):
        from sentence_transformers import SentenceTransformer
        logger.info(f"Loading local SentenceTransformer model: {model_name}...")
        try:
            self.model = SentenceTransformer(model_name, local_files_only=True)
        except Exception as e:
            logger.info(f"Model not found in local cache: {e}. Attempting download or fallback...")
            self.model = SentenceTransformer(model_name)
        self._dim = self.model.get_sentence_embedding_dimension()

    @property
    def dimension(self) -> int:
        return self._dim

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        if not texts:
            return []
        embeddings = self.model.encode(texts, convert_to_numpy=True, normalize_embeddings=True)
        return embeddings.tolist()

    def embed_query(self, text: str) -> List[float]:
        embedding = self.model.encode([text], convert_to_numpy=True, normalize_embeddings=True)
        return embedding[0].tolist()


class OpenAIEmbedding(BaseEmbedding):
    """OpenAI Embedding provider using text-embedding-3-small."""

    def __init__(self, api_key: str, model: str = "text-embedding-3-small"):
        from openai import OpenAI
        self.client = OpenAI(api_key=api_key)
        self.model = model
        self._dim = 1536

    @property
    def dimension(self) -> int:
        return self._dim

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        if not texts:
            return []
        response = self.client.embeddings.create(input=texts, model=self.model)
        return [item.embedding for item in response.data]

    def embed_query(self, text: str) -> List[float]:
        response = self.client.embeddings.create(input=[text], model=self.model)
        return response.data[0].embedding


class GeminiEmbedding(BaseEmbedding):
    """Google Gemini Embedding provider using the official google-genai SDK."""

    def __init__(self, api_key: str, model: str = "text-embedding-004"):
        from google import genai
        self.client = genai.Client(api_key=api_key)
        self.model = model
        self._dim = 768

    @property
    def dimension(self) -> int:
        return self._dim

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        if not texts:
            return []
        results: List[List[float]] = []
        batch_size = 100
        for i in range(0, len(texts), batch_size):
            batch = texts[i:i + batch_size]
            res = self.client.models.embed_content(model=self.model, contents=batch)
            results.extend(list(emb.values) for emb in res.embeddings)
        return results

    def embed_query(self, text: str) -> List[float]:
        res = self.client.models.embed_content(model=self.model, contents=text)
        return list(res.embeddings[0].values)


_EMBEDDING_INSTANCES: Dict[str, BaseEmbedding] = {}
_EMBEDDING_LOCK = threading.Lock()


def get_embedding_model(provider: Optional[str] = None) -> BaseEmbedding:
    """Factory creating and caching embedding providers keyed cleanly by resolved provider."""
    settings = get_settings()
    target_provider = (provider or settings.EMBEDDING_PROVIDER).lower()

    with _EMBEDDING_LOCK:
        if target_provider in _EMBEDDING_INSTANCES:
            return _EMBEDDING_INSTANCES[target_provider]

        model: Optional[BaseEmbedding] = None

        if target_provider in ("fast", "tfidf", "local_fast"):
            logger.info("Initializing FastLocalEmbedding (TF-IDF subword vectorizer)...")
            model = FastLocalEmbedding()

        elif target_provider == "openai" and settings.OPENAI_API_KEY:
            try:
                logger.info("Initializing OpenAI Embeddings...")
                model = OpenAIEmbedding(api_key=settings.OPENAI_API_KEY)
            except Exception as e:
                logger.warning(f"Failed to initialize OpenAI Embeddings: {e}. Falling back...")

        elif target_provider == "gemini" and settings.GEMINI_API_KEY:
            try:
                logger.info("Initializing Gemini Embeddings...")
                model = GeminiEmbedding(api_key=settings.GEMINI_API_KEY)
            except Exception as e:
                logger.warning(f"Failed to initialize Gemini Embeddings: {e}. Falling back...")

        if model is None:
            try:
                logger.info(f"Initializing Local SentenceTransformer ({settings.LOCAL_EMBEDDING_MODEL})...")
                model = SentenceTransformerEmbedding(model_name=settings.LOCAL_EMBEDDING_MODEL)
            except Exception as e:
                logger.warning(f"SentenceTransformer not available or failed: {e}. Using FastLocalEmbedding.")
                model = FastLocalEmbedding()

        _EMBEDDING_INSTANCES[target_provider] = model
        return model
