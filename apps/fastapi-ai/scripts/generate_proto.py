"""Regenerate checked-in Python stubs from the canonical backend contract."""
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
source = root.parents[1] / "packages/grpc-protos/src"
output = root / "app/grpc_server"
legacy = root.parents[1] / "proto/ai.proto"
if legacy.read_bytes().replace(b"\r\n", b"\n") != (source / "ai.proto").read_bytes().replace(b"\r\n", b"\n"):
    raise SystemExit("Legacy proto mirror differs from canonical contract")
subprocess.run([sys.executable, "-m", "grpc_tools.protoc", f"-I{source}",
                f"--python_out={output}", f"--pyi_out={output}",
                f"--grpc_python_out={output}", str(source / "ai.proto")], check=True)
stub = output / "ai_pb2_grpc.py"
stub.write_text(stub.read_text().replace("import ai_pb2 as ai__pb2", "from . import ai_pb2 as ai__pb2"))
