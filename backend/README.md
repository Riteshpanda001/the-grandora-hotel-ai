# The Grandora Hotel - AI Concierge Backend

A production-grade **Retrieval-Augmented Generation (RAG)** backend powering the five-star luxury AI Concierge for **The Grandora Hotel** (established 1928, 100 Grand Boulevard).

Built with **FastAPI**, **Pydantic v2**, modular embedding layers, persistent cosine-similarity vector store, and flexible LLM providers (**OpenAI**, **Google Gemini**, or **Local Concierge Engine**).

---

## 🌟 Key Features

- **Luxury Concierge Persona**: Impeccable hospitality etiquette, warm and courteous tone, strict groundedness in official hotel documentation.
- **Robust RAG Pipeline**:
  - Multi-page PDF text & metadata extraction with `pypdf`.
  - Content normalization and character-level recursive chunking with configurable overlap.
  - Pluggable vector embeddings (Local `SentenceTransformers`, Fast `TF-IDF/Subword` fallback, `OpenAI`, or `Google Gemini`).
  - Persistent zero-dependency Vector Store with high-speed NumPy cosine similarity ranking.
  - Source chunk citation tracking down to document name and page number.
- **Conversational Memory**: Session management preserving multi-turn dialogue context.
- **Streaming & Non-Streaming**: Supports synchronous REST JSON responses and Server-Sent Events (SSE) token streaming.
- **Guest Feedback Loop**: Dedicated feedback collection API for operations and quality audits.
- **Production Ready**: Full structured logging, configurable CORS, API Key protection, health diagnostics, CLI ingestion scripts, Dockerfile, and comprehensive test suite.

---

## 🏛 Architecture

```mermaid
flowchart LR
    Guest([Guest / Client Application]) -->|POST /api/v1/chat| API[FastAPI Application]
    API --> ChatSvc[Chat Service & Memory]
    ChatSvc --> RAG[RAG Pipeline]
    
    subgraph Retrieval
        RAG --> Retriever[TheGrandoraRetriever]
        Retriever --> VStore[(Persistent Vector Store)]
        VStore -.-> Embedder[Embeddings Engine]
    end
    
    subgraph Knowledge Base
        PDFs[Official Hotel PDF Compendium] --> Loader[Document Loader]
        Loader --> Splitter[Recursive Text Splitter]
        Splitter --> VStore
    end
    
    subgraph Generation
        RAG --> Prompt[Hospitality Prompt Template]
        Prompt --> LLM[LLM Service: OpenAI / Gemini / Mock]
    end
    
    LLM --> ResponseFormatter[Response Formatter & Citations]
    ResponseFormatter --> Guest
```

---

## 📁 Directory Structure

```
backend/
│
├── app/
│   ├── __init__.py
│   ├── main.py                     # FastAPI application setup, lifecycle, and middleware
│   │
│   ├── api/                        # API route controllers
│   │   ├── __init__.py
│   │   ├── chat.py                 # Chat and SSE streaming endpoints
│   │   ├── health.py               # Health checks and vector index diagnostics
│   │   └── feedback.py             # Guest rating and feedback endpoint
│   │
│   ├── core/                       # Core configuration and security
│   │   ├── __init__.py
│   │   ├── config.py               # Pydantic BaseSettings and path resolution
│   │   ├── security.py             # API Key validation & auth
│   │   └── logging_config.py       # Formatted structured logging
│   │
│   ├── rag/                        # Retrieval-Augmented Generation core
│   │   ├── __init__.py
│   │   ├── document_loader.py      # PDF, text, and directory loaders
│   │   ├── document_processor.py   # Text sanitization and metadata enrichment
│   │   ├── text_splitter.py        # RecursiveCharacterTextSplitter with overlap
│   │   ├── embeddings.py           # Embeddings interface (Local, OpenAI, Gemini)
│   │   ├── vector_store.py         # Persistent vector store with cosine search
│   │   ├── retriever.py            # Similarity search, ranking, and deduplication
│   │   ├── prompt_template.py      # Grandora Concierge persona & system directives
│   │   └── rag_pipeline.py         # End-to-end RAG orchestrator
│   │
│   ├── services/                   # Business logic layer
│   │   ├── __init__.py
│   │   ├── chat_service.py         # Multi-turn session history manager
│   │   ├── llm_service.py          # LLM abstraction with smart fallback
│   │   └── knowledge_service.py    # Document ingestion and index maintenance
│   │
│   ├── models/                     # Data contracts and schemas
│   │   ├── __init__.py
│   │   └── chat_models.py          # Pydantic v2 schemas for chat, sources, feedback
│   │
│   └── utils/                      # Helper utilities
│       ├── __init__.py
│       ├── pdf_utils.py            # PDF parsing, cleaning, and metadata
│       └── response_formatter.py   # Citation formatting and post-processing
│
├── knowledge_base/
│   ├── documents/                  # Raw official documents
│   │   └── The_Grandora_Hotel_Knowledge_Base.pdf
│   │
│   └── processed/                  # Processed document receipts and metadata
│
├── vector_store/                   # Persisted index and embeddings files
│
├── tests/                          # Automated test suite
│   ├── __init__.py
│   ├── test_document_loader.py     # PDF parsing tests
│   ├── test_retriever.py           # Vector search & retrieval tests
│   ├── test_rag_pipeline.py        # RAG flow & prompt tests
│   └── test_chat.py                # FastAPI integration tests
│
├── scripts/
│   ├── ingest_documents.py         # CLI document ingestion script
│   └── rebuild_vector_store.py     # CLI index rebuild script
│
├── .env                            # Active environment configuration
├── .env.example                    # Environment variable template
├── .gitignore                      # Git ignore rules
├── requirements.txt                # Python dependencies
├── Dockerfile                      # Production container image
└── README.md                       # Documentation
```

---

## 🚀 Quick Start Guide

### 1. Prerequisites
- Python 3.10+ (Tested through Python 3.14)
- Pip package manager

### 2. Environment Setup

```bash
cd backend

# Create virtual environment (optional but recommended)
python -m venv venv
# On Windows:
venv\Scripts\activate
# On Linux/macOS:
source venv/bin/activate

# Install dependencies
pip install -r requirements.txt
```

### 3. Configure `.env`

Copy `.env.example` to `.env` and adjust your preferred settings:

```ini
# LLM Provider Configuration ("mock", "openai", or "gemini")
LLM_PROVIDER=mock
OPENAI_API_KEY=your-openai-api-key-here
GEMINI_API_KEY=your-gemini-api-key-here

# Embeddings ("local", "openai", or "gemini")
EMBEDDING_PROVIDER=local
```

> **Note:** By default, `LLM_PROVIDER=mock` and `EMBEDDING_PROVIDER=local` are active, allowing **100% offline, immediate out-of-the-box execution** with realistic hotel concierge responses without needing external API credits.

---

## 📚 Knowledge Base Ingestion

The knowledge base contains `knowledge_base/documents/The_Grandora_Hotel_Knowledge_Base.pdf`, covering all aspects of hotel operations, room types, dining venues, spa facilities, check-in policies, and limousine transfers.

To ingest or re-index the documents:

```bash
# Ingest documents
python scripts/ingest_documents.py

# Or completely rebuild the index from scratch
python scripts/rebuild_vector_store.py
```

*Note: If the server starts with an empty vector store, it automatically ingests documents on startup.*

---

## 🏃 Running the Server

Start the FastAPI application with Uvicorn:

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Once started:
- **API Base:** [http://localhost:8000](http://localhost:8000)
- **Interactive Swagger Docs:** [http://localhost:8000/docs](http://localhost:8000/docs)
- **ReDoc Documentation:** [http://localhost:8000/redoc](http://localhost:8000/redoc)

---

## 📡 API Reference & Examples

### 1. Guest Concierge Chat
**`POST /api/v1/chat`**

**Request:**
```bash
curl -X POST "http://localhost:8000/api/v1/chat" \
     -H "Content-Type: application/json" \
     -d '{
       "message": "What time is check in and do you offer early check in?",
       "session_id": "guest_101"
     }'
```

**Response:**
```json
{
  "session_id": "guest_101",
  "message": "Warm greetings from The Grandora Hotel. Here are our standard check-in and check-out arrangements:\n\n• **Check-In Time:** 3:00 PM (15:00 local time).\n• **Check-Out Time:** 12:00 PM (12:00 noon local time).\n\n**Early Check-In & Late Check-Out Privileges:**\n• Early arrivals are accommodated complimentary based on availability...",
  "sources": [
    {
      "chunk_id": "The_Grandora_Hotel_Knowledge_Base.pdf_p1_c2",
      "document_name": "The_Grandora_Hotel_Knowledge_Base.pdf",
      "page_number": 1,
      "content": "3. Check-In & Check-Out Policies: Standard Check-In Time: 3:00 PM...",
      "score": 0.884,
      "metadata": { "file_type": "pdf" }
    }
  ],
  "response_time_ms": 12.4,
  "model_used": "Grandora Concierge Engine (Local Mock)"
}
```

---

### 2. Real-Time Token Streaming (SSE)
**`POST /api/v1/chat/stream`**

```bash
curl -X POST "http://localhost:8000/api/v1/chat/stream" \
     -H "Content-Type: application/json" \
     -d '{
       "message": "Tell me about The Gilded Spoon restaurant.",
       "session_id": "guest_101"
     }'
```

---

### 3. Session Conversation History
- **`GET /api/v1/chat/history/{session_id}`**: Retrieve session dialogue history.
- **`DELETE /api/v1/chat/history/{session_id}`**: Clear session history.

---

### 4. Guest Feedback
**`POST /api/v1/feedback`**

```bash
curl -X POST "http://localhost:8000/api/v1/feedback" \
     -H "Content-Type: application/json" \
     -d '{
       "session_id": "guest_101",
       "rating": 5,
       "comments": "The concierge gave impeccable details on private yacht charter arrangements!"
     }'
```

---

### 5. Health & Diagnostics
**`GET /health`** or **`GET /api/v1/health`**

```json
{
  "status": "healthy",
  "service": "The Grandora Hotel AI Concierge",
  "version": "1.0.0",
  "vector_store_loaded": true,
  "total_documents": 1,
  "total_chunks": 12,
  "embedding_provider": "local",
  "llm_provider": "mock",
  "timestamp": "2026-11-23T16:55:00"
}
```

---

## 🧪 Testing

Execute the complete automated test suite with `pytest`:

```bash
# Run all tests
pytest tests/ -v
```

---

## 🐳 Docker Deployment

Build and run using Docker:

```bash
# Build Docker image
docker build -t grandora-hotel-backend .

# Run container on port 8000
docker run -d -p 8000:8000 --name grandora-api grandora-hotel-backend
```

---

## 📜 License
Proprietary & Confidential - The Grandora Hotel Hospitality Group &copy; 2026.
