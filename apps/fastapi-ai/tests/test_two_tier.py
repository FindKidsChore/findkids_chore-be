import json
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

from PIL import Image
import httpx
from pydantic import ValidationError

from app.inference.two_tier import Box, Policy, POLICIES, TwoTierEngine, Verdict, gate, roi_bounds


class VisionTests(unittest.TestCase):
    def test_boundaries_and_overlap(self):
        p = Policy(("bed",), ("book",), "", presence_only=True)
        for score, expected in [(.399, "FAST_REJECT"), (.4, "VLM"), (.849, "VLM"), (.85, "FAST_APPROVE")]:
            self.assertEqual(gate(p, [Box("bed", score, (0, 0, 10, 10))])[0], expected)
        bed = Box("bed", .99, (0, 0, 10, 10))
        self.assertEqual(gate(p, [bed, Box("book", .9, (4, 4, 20, 20))])[0], "VLM")
        self.assertEqual(gate(p, [bed, Box("book", .9, (11, 11, 20, 20))])[0], "FAST_APPROVE")
        self.assertEqual(gate(POLICIES["MAKE_BED"], [bed])[0], "VLM")
        self.assertEqual(gate(p, [Box("person", .99, bed.xyxy)])[0], "FAST_REJECT")
        self.assertTrue(all(not v.presence_only for v in POLICIES.values()))

    def test_padded_crop_is_clamped_and_invalid_boxes_fail(self):
        self.assertEqual(roi_bounds((10, 20, 30, 60), (100, 200)), (8, 16, 32, 64))
        self.assertEqual(roi_bounds((0, 0, 20, 40), (20, 40)), (0, 0, 20, 40))
        with self.assertRaises(ValueError):
            roi_bounds((10, 10, 9, 10), (20, 40))

    def test_verdict_rejects_malformed_or_hurtful_feedback(self):
        good = dict(is_approved=False, confidence_score=.9, state_analysis="Chăn còn cuộn.", feedback="Con trải chăn nhé.")
        for changes in [dict(extra=True), dict(is_approved="true"), dict(feedback=" "), dict(confidence_score=1.1),
                        dict(confidence_score=float("nan")), dict(feedback="Con lười biếng.")]:
            with self.assertRaises(ValidationError):
                Verdict.model_validate_json(json.dumps({**good, **changes}))

    def test_pipeline_calls_judge_only_with_crop_and_only_when_required(self):
        e = TwoTierEngine(SimpleNamespace(YOLO_DEVICE="cpu", AI_APPROVAL_THRESHOLD=.8))
        e.model = Mock(names={0: "bed"})
        xyxy = Mock()
        xyxy.tolist.return_value = (10, 20, 30, 60)
        box = SimpleNamespace(cls=[0], conf=[.99], xyxy=[xyxy])
        with Image.new("RGB", (100, 200)) as im, patch.object(e, "judge") as judge:
            e.model.predict.return_value = [SimpleNamespace(boxes=[])]
            self.assertEqual(e.analyze(im, "MAKE_BED").route, "FAST_REJECT")
            judge.assert_not_called()
            e.model.predict.return_value = [SimpleNamespace(boxes=[box])]
            with patch.dict(POLICIES, {"TEST": Policy(("bed",), (), "", True)}):
                self.assertTrue(e.analyze(im, "TEST").is_approved)
            judge.assert_not_called()
            def verdict(crop, code, rubric):
                self.assertEqual(crop.size, (24, 48))
                self.assertEqual(code, "MAKE_BED")
                return Verdict(is_approved=False, confidence_score=.9, state_analysis="Chăn gấp đôi.", feedback="Con trải phẳng nhé.")
            judge.side_effect = verdict
            self.assertEqual(e.analyze(im, "MAKE_BED").message, "AI_NOT_COMPLETED")
            judge.side_effect = None
            judge.return_value = Verdict(is_approved=True, confidence_score=.4, state_analysis="Không rõ", feedback="Con chụp lại nhé.")
            self.assertEqual(e.analyze(im, "MAKE_BED").message, "AI_UNCERTAIN")

    def test_local_vlm_wire_format_and_malformed_reply(self):
        e = TwoTierEngine(SimpleNamespace(VLM_PROVIDER="local", LOCAL_VLM_PORT=8080, LOCAL_VLM_MODEL="fixture",
                                          AI_ANALYSIS_TIMEOUT_SECONDS=2))
        replies = [json.dumps(dict(is_approved=True, confidence_score=.95, state_analysis="Giường gọn.",
                                   feedback="Con xếp gối ngay ngắn rồi.")), "not JSON"]
        def respond(req):
            self.assertEqual(str(req.url), "http://127.0.0.1:8080/v1/chat/completions")
            body = json.loads(req.content)
            self.assertEqual(body["model"], "fixture")
            parts = body["messages"][0]["content"]
            self.assertIn("MAKE_BED", parts[0]["text"])
            self.assertTrue(parts[1]["image_url"]["url"].startswith("data:image/jpeg;base64,"))
            return httpx.Response(200, json={"choices": [{"message": {"content": replies.pop(0)}}]})
        factory = httpx.Client
        with Image.new("RGB", (100, 100)) as crop, patch("app.inference.two_tier.httpx.Client",
                side_effect=lambda **kw: factory(transport=httpx.MockTransport(respond), **kw)):
            self.assertTrue(e.judge(crop, "MAKE_BED", POLICIES["MAKE_BED"].rubric).is_approved)
            with self.assertRaises(ValidationError):
                e.judge(crop, "MAKE_BED", POLICIES["MAKE_BED"].rubric)

    def test_gemini_receives_only_cropped_jpeg_and_strict_verdict(self):
        settings = SimpleNamespace(VLM_PROVIDER="gemini", AI_API_KEY="test-key",
                                   GEMINI_VLM_MODEL="gemini-2.5-flash-lite",
                                   AI_ANALYSIS_TIMEOUT_SECONDS=3)
        e = TwoTierEngine(settings)
        response = SimpleNamespace(text=json.dumps(dict(is_approved=False, confidence_score=.91,
            state_analysis="Chăn còn cuộn.", feedback="Con trải chăn phẳng nhé.")))
        client = Mock()
        client.__enter__ = Mock(return_value=client)
        client.__exit__ = Mock(return_value=None)
        client.models.generate_content.return_value = response
        with patch("google.genai.Client", return_value=client) as factory, Image.new("RGB", (24, 48)) as crop:
            verdict = e.judge(crop, "MAKE_BED", POLICIES["MAKE_BED"].rubric)
        self.assertFalse(verdict.is_approved)
        self.assertEqual(factory.call_args.kwargs["api_key"], "test-key")
        kwargs = client.models.generate_content.call_args.kwargs
        self.assertEqual(kwargs["model"], settings.GEMINI_VLM_MODEL)
        self.assertIn("MAKE_BED", kwargs["contents"][0])
        self.assertEqual(kwargs["contents"][1].inline_data.mime_type, "image/jpeg")
        self.assertEqual(kwargs["config"].response_mime_type, "application/json")
        response.text = "not JSON"
        with patch("google.genai.Client", return_value=client), Image.new("RGB", (24, 48)) as crop:
            with self.assertRaises(ValidationError):
                e.judge(crop, "MAKE_BED", POLICIES["MAKE_BED"].rubric)

    def test_provider_readiness_keeps_local_available(self):
        e = TwoTierEngine(SimpleNamespace(VLM_PROVIDER="gemini", AI_API_KEY=""))
        self.assertFalse(e.vlm_ready())
        with self.assertRaises(ValueError):
            e.judge_gemini(b"jpeg", "rubric")
        e.settings.AI_API_KEY = "configured"
        self.assertTrue(e.vlm_ready())
