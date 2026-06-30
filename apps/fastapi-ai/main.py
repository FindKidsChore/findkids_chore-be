import time
import sys
import os

"""
File khởi chạy (Entrypoint) cho hệ thống AI Microservice (Python).
Hệ thống này cung cấp 2 giao thức đồng thời:
1. HTTP (REST API) thông qua FastAPI (Mặc định cổng 8000) phục vụ Health Check.
2. gRPC Server thông qua thư viện grpcio (Mặc định cổng 50051) phục vụ truyền tải nhị phân tốc độ cao với NestJS.

Mô hình AI nhận diện vật thể: Ultralytics YOLOv8.
"""

# Fix cho PyTorch khi chạy qua Turbo/NodeJS bị mất biến môi trường (gây lỗi getuser)
if "USERNAME" not in os.environ and "USER" not in os.environ:
    os.environ["USERNAME"] = "fastapi_user"
sys.path.insert(0, os.path.join(os.path.dirname(__file__), 'app', 'grpc_server'))

import asyncio
import grpc
from app.grpc_server import ai_pb2_grpc
from app.grpc_server.ai_service import AiServiceServicer

from fastapi import FastAPI, Request
from app.core.logger import setup_logging

# Khởi tạo logger
logger = setup_logging()

app = FastAPI(title="FindKids Chore AI Analytics")

@app.middleware("http")
async def log_requests(request: Request, call_next):
    """
    Middleware chặn mọi HTTP request để tính toán thời gian phản hồi (Process Time)
    và log ra màn hình với màu sắc phân loại trạng thái (Thành công/Lỗi).
    """
    start_time = time.time()
    response = await call_next(request)
    process_time = (time.time() - start_time) * 1000
    
    # Định dạng màu sắc dựa trên kết quả
    status_color = "<green>" if response.status_code < 400 else "<yellow>" if response.status_code < 500 else "<red>"
    time_color = "<green>" if process_time < 100 else "<yellow>" if process_time < 500 else "<red>"
    
    logger.opt(colors=True).info(
        f"<cyan><b>[{request.method}]</b></cyan> {request.url.path} "
        f"{status_color}{response.status_code}</> - "
        f"{time_color}+{process_time:.2f}ms</>"
    )
    return response

@app.on_event("startup")
async def startup_event():
    """
    Sự kiện được kích hoạt khi FastAPI Server vừa mới khởi động.
    Sử dụng Lifecycle Event để khởi tạo song song gRPC Server ngầm (Async Background).
    Việc này giúp cả 2 giao thức HTTP và gRPC cùng chia sẻ một process.
    """
    logger.info("FastAPI AI Service is starting up...")
    
    # Bật gRPC server chạy ngầm
    server = grpc.aio.server()
    ai_pb2_grpc.add_AIServiceServicer_to_server(AiServiceServicer(), server)
    listen_addr = '[::]:50051'
    server.add_insecure_port(listen_addr)
    logger.info(f"Starting gRPC server on {listen_addr}")
    
    # Không await wait_for_termination() để FastAPI vẫn khởi động bình thường
    await server.start()
    app.state.grpc_server = server

@app.on_event("shutdown")
async def shutdown_event():
    logger.info("Shutting down gRPC server...")
    if hasattr(app.state, 'grpc_server'):
        await app.state.grpc_server.stop(0)

@app.get("/")
def read_root():
    logger.info("Root endpoint accessed")
    return {"message": "FastAPI AI Service is running!"}
