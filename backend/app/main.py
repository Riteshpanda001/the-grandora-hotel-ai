"""
Main FastAPI application entry point for The Grandora Hotel AI Concierge backend.
Configures CORS, middleware, lifecycle events, and routes.
"""

import time
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.logging_config import logger
from app.db.database import get_database_manager
from app.rag.vector_store import TheGrandoraVectorStore
from app.rag.retriever import TheGrandoraRetriever
from app.rag.rag_pipeline import RAGPipeline
from app.services.llm_service import get_llm_service
from app.services.chat_service import ChatService
from app.services.knowledge_service import KnowledgeService

from app.api.health import router as health_router, set_health_vector_store
from app.api.chat import router as chat_router, set_chat_service
from app.api.feedback import router as feedback_router
from app.api.inquiries import router as inquiries_router
from app.api.hotel_info import router as hotel_info_router
from app.api.audit import router as audit_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Application lifespan manager.
    Initializes vector store, retriever, RAG pipeline, and services.
    Ensures knowledge base documents are ingested on first run.
    """
    settings = get_settings()
    settings.validate_production_security()
    logger.info(f"Initializing {settings.PROJECT_NAME} v{settings.PROJECT_VERSION} [{settings.ENVIRONMENT}]")

    # 0. Initialize authoritative SQLite database & run one-time versioned migrations
    db = get_database_manager()
    logger.info(f"Database initialized at schema v{db.get_schema_version()} ({db.db_path.name}).")

    # 1. Initialize persistent vector store
    vector_store = TheGrandoraVectorStore()
    set_health_vector_store(vector_store)

    # 2. Check if vector store is populated; if empty, ingest documents
    if vector_store.count() == 0:
        logger.info("Vector store is empty on startup. Triggering initial document ingestion...")
        knowledge_service = KnowledgeService(vector_store)
        res = knowledge_service.ingest_all_documents()
        logger.info(f"Initial ingestion finished: {res.total_chunks_created} chunks indexed.")
    else:
        logger.info(f"Vector store loaded with {vector_store.count()} pre-existing chunks.")

    # 3. Assemble RAG pipeline
    retriever = TheGrandoraRetriever(vector_store)
    llm_service = get_llm_service()
    rag_pipeline = RAGPipeline(retriever=retriever, llm_service=llm_service)

    # 4. Initialize chat service
    chat_service = ChatService(rag_pipeline=rag_pipeline)
    set_chat_service(chat_service)

    logger.info("The Grandora Hotel AI Concierge Backend successfully initialized and ready for guest service.")

    yield

    logger.info("Shutting down The Grandora Hotel Backend.")


def create_application() -> FastAPI:
    """Builds and configures the FastAPI application instance."""
    settings = get_settings()

    docs_enabled = not settings.is_production or settings.DEBUG
    app = FastAPI(
        title=settings.PROJECT_NAME,
        version=settings.PROJECT_VERSION,
        description="Production-Grade Retrieval-Augmented Generation (RAG) Backend for The Grandora Hotel Five-Star AI Concierge.",
        lifespan=lifespan,
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
    )

    # CORS Middleware (environment-based allowlist; wildcard '*' blocked)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Accept", "X-API-Key", "X-Request-ID"],
    )

    # Request Size Limit, Timing & Security Headers Middleware
    @app.middleware("http")
    async def security_and_timing_middleware(request: Request, call_next):
        max_bytes = settings.MAX_REQUEST_BODY_BYTES
        content_length = request.headers.get("content-length")
        if content_length:
            try:
                if int(content_length) > max_bytes:
                    return JSONResponse(
                        status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                        content={"detail": f"Request body exceeds maximum allowed size of {max_bytes} bytes."},
                    )
            except ValueError:
                return JSONResponse(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    content={"detail": "Invalid Content-Length header."},
                )

        if request.method in {"POST", "PUT", "PATCH"}:
            body = await request.body()
            if len(body) > max_bytes:
                return JSONResponse(
                    status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                    content={"detail": f"Request body exceeds maximum allowed size of {max_bytes} bytes."},
                )

        start_time = time.perf_counter()
        response = await call_next(request)
        process_time = round((time.perf_counter() - start_time) * 1000, 2)

        response.headers["X-Process-Time-Ms"] = str(process_time)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
        response.headers["X-XSS-Protection"] = "0"
        if settings.ENVIRONMENT.lower() == "production":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response

    # Global Exception Handler (never leak internal tracebacks or secrets)
    @app.exception_handler(Exception)
    async def global_exception_handler(request: Request, exc: Exception):
        logger.error(f"Unhandled Exception on {request.method} {request.url.path}: {type(exc).__name__}", exc_info=True)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={
                "detail": "An internal hotel server error occurred. Please contact the front desk if the issue persists.",
                "path": request.url.path,
            }
        )

    # Register Routers across /api/v1, /api, and root
    api_prefix = settings.API_V1_PREFIX
    for prefix in [api_prefix, "/api"]:
        app.include_router(health_router, prefix=prefix)
        app.include_router(chat_router, prefix=prefix)
        app.include_router(feedback_router, prefix=prefix)
        app.include_router(inquiries_router, prefix=prefix)
        app.include_router(hotel_info_router, prefix=prefix)
        app.include_router(audit_router, prefix=prefix)

    app.include_router(health_router)  # Expose /health at root

    @app.get("/", tags=["Root"])
    async def root():
        return {
            "service": settings.PROJECT_NAME,
            "version": settings.PROJECT_VERSION,
            "status": "online",
            "message": "Welcome to The Grandora Hotel AI Concierge API. Visit /docs for the interactive API reference.",
            "documentation": "/docs"
        }

    return app


app = create_application()


if __name__ == "__main__":
    import uvicorn
    settings = get_settings()
    uvicorn.run("app.main:app", host=settings.HOST, port=settings.PORT, reload=settings.DEBUG)
