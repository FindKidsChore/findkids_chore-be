"""Smoke test the local trained artifact and real gRPC server; no external image/network needed."""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import grpc
from PIL import Image
from main import app, lifespan
from app.core.config import settings
from app.grpc_server import ai_pb2, ai_pb2_grpc


async def check():
    async with lifespan(app):
        assert app.state.engine.ready, "Trained model did not load"
        image = Image.new("RGB", (640, 640))
        result = await asyncio.to_thread(app.state.engine.analyze, image, "MAKE_BED")
        image.close()
        assert not result.is_approved, "Blank proof must not be approved"
        async with grpc.aio.insecure_channel(f"127.0.0.1:{settings.AI_GRPC_PORT}") as channel:
            stub = ai_pb2_grpc.AIServiceStub(channel)
            health = await stub.HealthCheck(ai_pb2.HealthCheckRequest(), timeout=3)
            assert health.healthy
            unsupported = await stub.AnalyzeImage(ai_pb2.AnalyzeImageRequest(choreType="CUSTOM"), timeout=3)
            assert not unsupported.isApproved
        print("Real model warmup, blank-image inference and gRPC health passed")


if __name__ == "__main__":
    asyncio.run(check())
