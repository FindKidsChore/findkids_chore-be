import json
import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

from PIL import Image
import httpx
from pydantic import ValidationError

from app.inference.chore_mapping import CHORE_CLASS_MAP, MODEL_CLASS_LABELS
from app.inference.two_tier import Box, Policy, POLICIES, TwoTierEngine, Verdict, gate, roi_bounds


class VisionTests(unittest.TestCase):
    def test_coco_routes_only_three_chores_to_gemini(self):
        e = TwoTierEngine(SimpleNamespace(YOLO_DEVICE="cpu", AI_APPROVAL_THRESHOLD=.8))
        e.detector_kind = "coco"
        e.model = Mock(names={0: "bed", 1: "dining table", 2: "bowl", 3: "cup", 4: "sink"})
        xyxy = Mock()
        xyxy.tolist.return_value = (10, 20, 30, 60)
        with Image.new("RGB", (100, 200)) as image, patch.object(e, "judge") as judge:
            judge.return_value = Verdict(is_approved=True, confidence_score=.9,
                state_analysis="Đã xong.", feedback="Con làm tốt lắm.")
            for kind, index in (("MAKE_BED", 0), ("CLEAN_DESK", 1), ("WASH_DISHES", 2)):
                box = SimpleNamespace(cls=[index], conf=[.9], xyxy=[xyxy])
                e.model.predict.return_value = [SimpleNamespace(boxes=[box])]
                result = e.analyze(image, kind)
                self.assertEqual((result.route, result.message), ("VLM", "AI_APPROVED"))
            self.assertEqual(judge.call_count, 3)
            self.assertEqual(judge.call_args.args[0].size, image.size)
            for kind in ("FOLD_CLOTHES", "TAKE_OUT_TRASH", "CLEAN_ROOM", "FEED_PET"):
                self.assertEqual(e.analyze(image, kind).route, "MANUAL")
            e.model.predict.return_value = [SimpleNamespace(boxes=[])]
            self.assertEqual(e.analyze(image, "MAKE_BED").route, "NO_TARGET")

    def test_paused_types_skip_detector_and_vlm_but_keep_checkpoint_labels(self):
        self.assertEqual(len(CHORE_CLASS_MAP), 5)
        self.assertEqual(len(MODEL_CLASS_LABELS), 14)
        e = TwoTierEngine(SimpleNamespace())
        e.model = Mock()
        with Image.new("RGB", (100, 100)) as image, patch.object(e, "judge") as judge:
            for kind in ("CLEAN_ROOM", "FEED_PET"):
                self.assertNotIn(kind, CHORE_CLASS_MAP)
                result = e.analyze(image, kind)
                self.assertEqual((result.message, result.route), ("UNSUPPORTED_CHORE_TYPE", "MANUAL"))
            e.model.predict.assert_not_called()
            judge.assert_not_called()

    def test_trained_state_labels_gate_vlm_without_fast_verdicts(self):
        self.assertEqual(set(POLICIES), set(CHORE_CLASS_MAP))
        for chore_type, (positive, negative) in CHORE_CLASS_MAP.items():
            policy = POLICIES[chore_type]
            self.assertEqual((policy.positive_label, policy.negative_label), (positive, negative))
            pos = Box(positive, .9, (0, 0, 20, 20))
            neg = Box(negative, .9, (0, 0, 20, 20))
            self.assertEqual(gate(policy, [pos])[0], "VLM")
            self.assertEqual(gate(policy, [neg])[0], "VLM")
            self.assertEqual(gate(policy, [pos, neg])[0], "CONFLICT")
            self.assertEqual(gate(policy, [Box(positive, .49, pos.xyxy)])[0], "NO_TARGET")
            self.assertEqual(gate(policy, [Box("person", .99, pos.xyxy)])[0], "NO_TARGET")

        e = TwoTierEngine(SimpleNamespace(YOLO_DEVICE="cpu", AI_APPROVAL_THRESHOLD=.8))
        e.model = Mock(names={0: "dog"})
        xyxy = Mock()
        xyxy.tolist.return_value = (0, 0, 20, 20)
        box = SimpleNamespace(cls=[0], conf=[.99], xyxy=[xyxy])
        e.model.predict.return_value = [SimpleNamespace(boxes=[box])]
        with Image.new("RGB", (100, 100)) as image, patch.object(e, "judge") as judge:
            result = e.analyze(image, "FOLD_CLOTHES")
        self.assertEqual((result.message, result.route), ("AI_UNCERTAIN", "NO_TARGET"))
        judge.assert_not_called()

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
        e.model = Mock(names={0: "bed_made", 1: "bed_unmade"})
        xyxy = Mock()
        xyxy.tolist.return_value = (10, 20, 30, 60)
        box = SimpleNamespace(cls=[0], conf=[.99], xyxy=[xyxy])
        negative_box = SimpleNamespace(cls=[1], conf=[.99], xyxy=[xyxy])
        with Image.new("RGB", (100, 200)) as im, patch.object(e, "judge") as judge:
            e.model.predict.return_value = [SimpleNamespace(boxes=[])]
            self.assertEqual(e.analyze(im, "MAKE_BED").route, "NO_TARGET")
            judge.assert_not_called()
            e.model.predict.return_value = [SimpleNamespace(boxes=[box, negative_box])]
            self.assertEqual(e.analyze(im, "MAKE_BED").route, "CONFLICT")
            judge.assert_not_called()
            e.model.predict.return_value = [SimpleNamespace(boxes=[box])]
            def verdict(crop, code, rubric):
                self.assertEqual(crop.size, (24, 48))
                self.assertEqual(code, "MAKE_BED")
                return Verdict(is_approved=False, confidence_score=.9, state_analysis="Chăn gấp đôi.", feedback="Con trải phẳng nhé.")
            judge.side_effect = verdict
            self.assertEqual(e.analyze(im, "MAKE_BED").message, "AI_NOT_COMPLETED")
            judge.side_effect = None
            judge.return_value = Verdict(is_approved=True, confidence_score=.4, state_analysis="Không rõ", feedback="Con chụp lại nhé.")
            self.assertEqual(e.analyze(im, "MAKE_BED").message, "AI_UNCERTAIN")
            e.model.predict.return_value = [SimpleNamespace(boxes=[negative_box])]
            judge.return_value = Verdict(is_approved=True, confidence_score=.9, state_analysis="Gọn", feedback="Con làm tốt rồi.")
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
        self.assertEqual(kwargs["config"].response_schema["properties"]["feedback"], {"type": "STRING"})
        self.assertNotIn("additionalProperties", kwargs["config"].response_schema)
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
