import time
from fastapi import FastAPI, Request
from app.core.logger import setup_logging

# Khởi tạo logger
logger = setup_logging()

app = FastAPI(title="FindKids Chore AI Analytics")

@app.middleware("http")
async def log_requests(request: Request, call_next):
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
    logger.info("FastAPI AI Service is starting up...")

@app.get("/")
def read_root():
    logger.info("Root endpoint accessed")
    return {"message": "FastAPI AI Service is running!"}
