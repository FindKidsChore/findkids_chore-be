from dataclasses import dataclass
from pathlib import Path
from threading import Lock
import math

from app.inference.chore_mapping import CHORE_CLASS_MAP


@dataclass(frozen=True)
class Evaluation:
    is_approved: bool = False
    confidence: float = 0.0
    detected_label: str = ""
    message: str = "AI_UNCERTAIN"


def evaluate(chore_type, detections, threshold=0.8):
    pair = CHORE_CLASS_MAP.get(chore_type)
    if pair is None:
        return Evaluation(message="UNSUPPORTED_CHORE_TYPE")
    relevant = [(label, score) for label, score in detections
                if label in pair and math.isfinite(score) and 0 <= score <= 1]
    if not relevant:
        return Evaluation(message="UNRELATED_IMAGE" if detections else "AI_UNCERTAIN")
    positive = max((score for label, score in relevant if label == pair[0]), default=0)
    negative = max((score for label, score in relevant if label == pair[1]), default=0)
    # A conflicting object is evidence for manual review, even if a positive box is stronger.
    if positive and negative:
        return Evaluation(False, max(positive, negative), "", "AI_CONFLICTING_EVIDENCE")
    if positive >= threshold:
        return Evaluation(True, positive, pair[0], "AI_APPROVED")
    return Evaluation(False, max(positive, negative), pair[1] if negative else pair[0],
                      "AI_NOT_COMPLETED" if negative >= threshold else "AI_UNCERTAIN")


class ChoreInferenceEngine:
    def __init__(self, settings):
        self.settings = settings
        self.model = None
        self.lock = Lock()

    @property
    def ready(self):
        return self.model is not None

    def load(self):
        from ultralytics import YOLO
        path = Path(self.settings.YOLO_MODEL_PATH)
        if not path.is_absolute():
            path = Path(__file__).resolve().parents[2] / path
        if not path.is_file():
            raise FileNotFoundError("Configured model artifact is missing")
        model = YOLO(str(path))
        expected = {label for pair in CHORE_CLASS_MAP.values() for label in pair}
        if model.task != "detect" or set(model.names.values()) != expected:
            raise ValueError("Model task/classes do not match the chore contract")
        # Warm up before reporting readiness; do not download demo inputs.
        from PIL import Image
        model.predict(Image.new("RGB", (640, 640)), device=self.settings.YOLO_DEVICE,
                      imgsz=640, verbose=False)
        self.model = model

    def analyze(self, image, chore_type):
        if not self.ready:
            return Evaluation(message="AI_SERVICE_UNAVAILABLE")
        # A shared Ultralytics predictor is not thread safe.
        with self.lock:
            results = self.model.predict(image, imgsz=640, verbose=False,
                                         device=self.settings.YOLO_DEVICE,
                                         conf=self.settings.YOLO_DETECTION_THRESHOLD)
            detections = [(self.model.names[int(box.cls[0])], float(box.conf[0]))
                          for result in results for box in result.boxes]
        return evaluate(chore_type, detections, self.settings.AI_APPROVAL_THRESHOLD)
