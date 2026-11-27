"""Exercise the real detector and configured VLM when a consented proof is supplied."""
import argparse
import sys
from pathlib import Path
from time import perf_counter

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from PIL import Image
from app.core.config import settings
from app.inference.image_loader import ImageLoader
from app.inference.two_tier import POLICIES, TwoTierEngine


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--image", type=Path, help="Consented local proof; never uploaded")
    parser.add_argument("--chore", choices=list(POLICIES), default="MAKE_BED")
    parser.add_argument("--expect", choices=["AI_APPROVED", "AI_NOT_COMPLETED", "AI_UNCERTAIN"])
    args = parser.parse_args()
    engine = TwoTierEngine(settings)
    engine.load()
    if args.image:
        if not engine.vlm_ready():
            sys.exit("VLM not configured: check selected provider and its credentials/model.")
        if args.image.stat().st_size > settings.MAX_IMAGE_SIZE_MB * 1024 * 1024:
            sys.exit("Image too large.")
        image = ImageLoader(settings).decode(args.image.read_bytes())
    else:
        image = Image.new("RGB", (640, 480))
    with image:
        start = perf_counter()
        result = engine.analyze(image, args.chore)
        print(f"version={engine.version} route={result.route} result={result.message} "
              f"confidence={result.confidence:.3f} duration_ms={(perf_counter()-start)*1000:.0f}")
    if not args.image and result.route != "FAST_REJECT":
        sys.exit("Blank image incorrectly routed.")
    if args.image and result.route != "VLM":
        sys.exit("Detector did not select a target; this was NOT a VLM smoke test.")
    if args.expect and result.message != args.expect:
        sys.exit("Verdict did not match expectation.")


if __name__ == "__main__":
    main()
