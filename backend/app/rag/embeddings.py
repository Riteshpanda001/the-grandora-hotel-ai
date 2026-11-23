"""
Embeddings interface and providers for The Grandora Hotel RAG.
Supports Local Sentence-Transformers, Fast TF-IDF / Subword embedding fallback,
OpenAI Embeddings, and Google Gemini Embeddings.
"""

from abc import ABC, abstractmethod
from typing import List, Optional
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
        from sklearn.feature_extraction.text import TfidfVectorizer
        self._vectorizer = TfidfVectorizer(
            analyzer="char_wb",
            ngram_range=(3, 5),
            max_features=max_features,
            norm="l2",
            sublinear_tf=True
        )

    @property
    def dimension(self) -> int:
        return self._max_features

    def fit_if_needed(self, texts: List[str]) -> None:
        """Fits vocabulary on corpus if not already fitted."""
        if not self._fitted and texts:
            self._vectorizer.fit(texts)
            self._fitted = True

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        if not texts:
            return []
        if not self._fitted:
            self.fit_if_needed(texts)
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
            # Fallback hash vector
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
        """Deterministic hashing fallback if vectorizer is not yet fitted."""
        vec = np.zeros(self._max_features, dtype=np.float32)
        words = text.lower().split()
        if not words:
            return vec.tolist()
        for w in words:
            h = hash(w) % self._max_features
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
            # If offline, this raises so caller immediately falls back to FastLocalEmbedding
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
    """Google Gemini Embedding provider."""

    def __init__(self, api_key: str, model: str = "models/text-embedding-004"):
        import google.generativeai as genai
        genai.configure(api_key=api_key)
        self.model = model
        self._dim = 768

    @property
    def dimension(self) -> int:
        return self._dim

    def embed_documents(self, texts: List[str]) -> List[List[float]]:
        if not texts:
            return []
        import google.generativeai as genai
        res = genai.embed_content(model=self.model, content=texts, task_type="retrieval_document")
        return res["embedding"]

    def embed_query(self, text: str) -> List[float]:
        import google.generativeai as genai
        res = genai.embed_content(model=self.model, content=text, task_type="retrieval_query")
        return res["embedding"]


_EMBEDDING_SINGLETON: Optional[BaseEmbedding] = None


def get_embedding_model(provider: Optional[str] = None) -> BaseEmbedding:
    """Factory creating and caching the configured embedding provider."""
    global _EMBEDDING_SINGLETON
    if _EMBEDDING_SINGLETON is not None:
        return _EMBEDDING_SINGLETON

    settings = get_settings()
    target_provider = (provider or settings.EMBEDDING_PROVIDER).lower()

    if target_provider in ("fast", "tfidf", "local_fast"):
        logger.info("Initializing FastLocalEmbedding (TF-IDF subword vectorizer)...")
        _EMBEDDING_SINGLETON = FastLocalEmbedding()
        return _EMBEDDING_SINGLETON

    if target_provider == "openai" and settings.OPENAI_API_KEY:
        try:
            logger.info("Initializing OpenAI Embeddings...")
            _EMBEDDING_SINGLETON = OpenAIEmbedding(api_key=settings.OPENAI_API_KEY)
            return _EMBEDDING_SINGLETON
        except Exception as e:
            logger.warning(f"Failed to initialize OpenAI Embeddings: {e}. Falling back...")

    if target_provider == "gemini" and settings.GEMINI_API_KEY:
        try:
            logger.info("Initializing Gemini Embeddings...")
            _EMBEDDING_SINGLETON = GeminiEmbedding(api_key=settings.GEMINI_API_KEY)
            return _EMBEDDING_SINGLETON
        except Exception as e:
            logger.warning(f"Failed to initialize Gemini Embeddings: {e}. Falling back...")

    # Default: Try SentenceTransformer, fallback to FastLocalEmbedding
    try:
        logger.info(f"Initializing Local SentenceTransformer ({settings.LOCAL_EMBEDDING_MODEL})...")
        _EMBEDDING_SINGLETON = SentenceTransformerEmbedding(model_name=settings.LOCAL_EMBEDDING_MODEL)
        return _EMBEDDING_SINGLETON
    except Exception as e:
        logger.warning(f"SentenceTransformer not available or failed: {e}. Using FastLocalEmbedding.")
        _EMBEDDING_SINGLETON = FastLocalEmbedding()
        return _EMBEDDING_SINGLETON
