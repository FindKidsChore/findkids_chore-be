"""HTTP readiness on 8000 and internal gRPC inference on 50051 (one process)."""
import asyncio
import os
from contextlib import asynccontextmanager

os.environ.setdefault("USERNAME", "fastapi_user")

import grpc
from fastapi import FastAPI
from fastapi.responses import JSONResponse
from app.core.config import settings
from app.core.logger import setup_logging
from app.grpc_server import ai_pb2_grpc
from app.grpc_server.ai_service import AiServiceServicer
from app.inference.chore_inference import ChoreInferenceEngine
from app.inference.image_loader import ImageLoader
from app.inference.two_tier import TwoTierEngine

logger = setup_logging()


@asynccontextmanager
async def lifespan(app):
    engine = TwoTierEngine(settings) if settings.TWO_TIER_VISION else ChoreInferenceEngine(settings)
    try:
        await asyncio.to_thread(engine.load)
        logger.info("FindKids chore model ready")
    except Exception:
        logger.error("Chore model unavailable; requests will require manual review")
    app.state.engine = engine
    servicer = AiServiceServicer(engine, ImageLoader(settings), settings)
    server = grpc.aio.server(options=[("grpc.max_receive_message_length", 64 * 1024)])
    ai_pb2_grpc.add_AIServiceServicer_to_server(servicer, server)
    if not server.add_insecure_port(f"[::]:{settings.AI_GRPC_PORT}"):
        raise RuntimeError("Cannot bind AI gRPC port")
    await server.start()
    try:
        yield
    finally:
        await server.stop(5)
        if servicer.active is not None:
            await asyncio.gather(servicer.active, return_exceptions=True)


app = FastAPI(title="FindKids Chore AI", lifespan=lifespan)


@app.get("/")
def root():
    return {"message": "FastAPI AI Service is running!"}


@app.get("/health/ready")
def readiness():
    healthy = app.state.engine.ready
    components = {}
    if isinstance(app.state.engine, TwoTierEngine):
        vlm = app.state.engine.vlm_ready()
        components = {"detectorReady": healthy, "vlmReady": vlm}
        healthy = healthy and vlm
    return JSONResponse({"healthy": healthy, **components, "modelVersion": getattr(app.state.engine, "version", "findkids-chore-v1")},
                        status_code=200 if healthy else 503)
