import asyncio
import io
import unittest
from unittest.mock import AsyncMock, patch
from types import SimpleNamespace
import grpc
import httpx
from PIL import Image, UnidentifiedImageError
from app.core.config import Settings
from app.inference.chore_mapping import CHORE_CLASS_MAP
from app.inference.chore_inference import evaluate, Evaluation
from app.inference.image_loader import ImageLoader, InvalidImage
from app.grpc_server import ai_pb2, ai_pb2_grpc
from app.grpc_server.ai_service import AiServiceServicer


class EvaluationTests(unittest.TestCase):
    def test_all_seven_pairs(self):
        for kind, (positive, negative) in CHORE_CLASS_MAP.items():
            with self.subTest(kind=kind):
                self.assertTrue(evaluate(kind, [(positive, .9)]).is_approved)
                self.assertFalse(evaluate(kind, [(negative, .99)]).is_approved)
                self.assertFalse(evaluate(kind, [(positive, .99), (negative, .5)]).is_approved)
                self.assertFalse(evaluate(kind, [(positive, .79)]).is_approved)
                self.assertTrue(evaluate(kind, [(positive, .8)]).is_approved)

    def test_unrelated_stronger_box_does_not_hide_relevant_evidence(self):
        result = evaluate("MAKE_BED", [("tidy_desk", .99), ("bed_made", .9)])
        self.assertTrue(result.is_approved)
        self.assertEqual(result.detected_label, "bed_made")

    def test_unknown_empty_unrelated_and_invalid_confidence(self):
        for kind, detections in [("CUSTOM", [("bed_made", .99)]), ("MAKE_BED", []),
                                 ("MAKE_BED", [("tidy_room", .99)]),
                                 ("MAKE_BED", [("bed_made", float("nan"))]),
                                 ("MAKE_BED", [("bed_made", 90)])]:
            self.assertFalse(evaluate(kind, detections).is_approved)


class ImageTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.settings = Settings(_env_file=None, ALLOWED_IMAGE_HOSTS="cdn.example.com", MAX_IMAGE_SIZE_MB=1)
        self.dns = patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("8.8.8.8", 443))])
        self.dns.start()
        self.addCleanup(self.dns.stop)
        buffer = io.BytesIO()
        Image.new("RGB", (16, 16)).save(buffer, format="PNG")
        self.png = buffer.getvalue()

    def loader(self, response):
        return ImageLoader(self.settings, httpx.MockTransport(lambda request: response))

    async def test_valid_and_concurrent_downloads(self):
        loader = self.loader(httpx.Response(200, headers={"content-type": "image/png"}, content=self.png))
        images = await asyncio.gather(*(loader.download("https://cdn.example.com/proof.png") for _ in range(2)))
        self.assertIsNot(images[0], images[1])
        self.assertEqual(images[0].size, (16, 16))
        for image in images:
            image.close()

    async def test_missing_content_type_requires_valid_image(self):
        image = await self.loader(httpx.Response(200, content=self.png)).download(
            "https://cdn.example.com/proof.png"
        )
        self.assertEqual(image.size, (16, 16))
        image.close()
        with self.assertRaises(UnidentifiedImageError):
            await self.loader(httpx.Response(200, content=b"not an image")).download(
                "https://cdn.example.com/proof.png"
            )

    async def test_invalid_urls(self):
        for url in ["http://cdn.example.com/a", "https://evil.example/a", "https://cdn.example.com.evil/a",
                    "https://user:pass@cdn.example.com/a", "https://cdn.example.com:444/a"]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                await self.loader(httpx.Response(200)).download(url)

    async def test_private_dns_blocked(self):
        with patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("127.0.0.1", 443))]):
            with self.assertRaises(InvalidImage):
                await self.loader(httpx.Response(200)).download("https://cdn.example.com/a")

    async def test_no_redirect_mime_size_and_bad_content(self):
        responses = [httpx.Response(302, headers={"location": "http://127.0.0.1"}),
                     httpx.Response(403), httpx.Response(200, headers={"content-type": "text/html"}),
                     httpx.Response(200, headers={"content-type": "image/png", "content-length": "2000000"}),
                     httpx.Response(200, headers={"content-type": "image/png"}, content=b"x" * 1048577),
                     httpx.Response(200, headers={"content-type": "image/png"}, content=b"bad")]
        for response in responses:
            with self.subTest(status=response.status_code), self.assertRaises(Exception):
                await self.loader(response).download("https://cdn.example.com/a")

    async def test_dns_pinned_with_tls_hostname(self):
        def handler(request):
            self.assertEqual(request.url.host, "8.8.8.8")
            self.assertEqual(request.headers["host"], "cdn.example.com")
            self.assertEqual(request.extensions["sni_hostname"], "cdn.example.com")
            return httpx.Response(200, headers={"content-type": "image/png"}, content=self.png)
        image = await ImageLoader(self.settings, httpx.MockTransport(handler)).download("https://cdn.example.com/a")
        image.close()


class GrpcTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.settings = Settings(_env_file=None, AI_ANALYSIS_TIMEOUT_SECONDS=.05)
        engine = SimpleNamespace(ready=True, analyze=lambda image, kind: Evaluation(True, .9, "bed_made", "AI_APPROVED"))
        self.loader = SimpleNamespace(download=AsyncMock(side_effect=lambda url: Image.new("RGB", (16, 16))))
        self.servicer = AiServiceServicer(engine, self.loader, self.settings)
        self.server = grpc.aio.server()
        ai_pb2_grpc.add_AIServiceServicer_to_server(self.servicer, self.server)
        port = self.server.add_insecure_port("127.0.0.1:0")
        await self.server.start()
        self.channel = grpc.aio.insecure_channel(f"127.0.0.1:{port}")
        self.stub = ai_pb2_grpc.AIServiceStub(self.channel)

    async def asyncTearDown(self):
        if self.servicer.active:
            await asyncio.gather(self.servicer.active, return_exceptions=True)
        await self.channel.close()
        await self.server.stop(0)

    async def test_wire_contract_and_readiness(self):
        health = await self.stub.HealthCheck(ai_pb2.HealthCheckRequest())
        self.assertTrue(health.healthy)
        result = await self.stub.AnalyzeImage(ai_pb2.AnalyzeImageRequest(imageUrl="https://cdn.example/a", choreType="MAKE_BED"))
        self.assertTrue(result.isApproved)
        self.assertAlmostEqual(result.confidence, .9, places=5)
        self.assertEqual(result.detectedLabel, "bed_made")
        self.assertEqual(result.modelVersion, "findkids-chore-v1")

    async def test_failure_never_random_approval(self):
        self.loader.download.side_effect = ValueError("bad image")
        result = await self.stub.AnalyzeImage(ai_pb2.AnalyzeImageRequest(choreType="MAKE_BED"))
        self.assertFalse(result.isApproved)
        self.assertEqual(result.confidence, 0)
        self.servicer.engine.ready = False
        health = await self.stub.HealthCheck(ai_pb2.HealthCheckRequest())
        self.assertFalse(health.healthy)

    async def test_timeout_keeps_slot_until_work_finishes(self):
        async def slow(url):
            await asyncio.sleep(.2)
            return Image.new("RGB", (16, 16))
        self.loader.download.side_effect = slow
        request = ai_pb2.AnalyzeImageRequest(choreType="MAKE_BED")
        result = await self.stub.AnalyzeImage(request)
        self.assertEqual(result.message, "AI_TIMEOUT")
        busy = await self.stub.AnalyzeImage(request)
        self.assertEqual(busy.message, "AI_BUSY")
