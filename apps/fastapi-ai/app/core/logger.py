import os
import sys
from loguru import logger

# Định dạng log cho Console và File
LOG_FORMAT = (
    "<green>{time:YYYY-MM-DD HH:mm:ss}</green> | "
    "<level>{level: <8}</level> | "
    "<cyan>{name}</cyan>:<cyan>{function}</cyan>:<cyan>{line}</cyan> - "
    "<level>{message}</level>"
)

def setup_logging():
    # Kiểm tra môi trường (prod = INFO, dev = DEBUG)
    env = os.getenv("ENVIRONMENT", os.getenv("NODE_ENV", "dev")).lower()
    is_production = env in ["prod", "production"]
    log_level = "INFO" if is_production else "DEBUG"

    # Xóa cấu hình logger mặc định của loguru
    logger.remove()

    # Thêm logger cho màn hình Console
    logger.add(
        sys.stderr,
        format=LOG_FORMAT,
        level=log_level,
        colorize=True,
    )

    # Thêm logger ghi vào file với cấu hình xoay vòng 10MB
    log_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "logs")
    os.makedirs(log_dir, exist_ok=True)
    log_file_path = os.path.join(log_dir, "app_{time:YYYY-MM-DD}.log")

    logger.add(
        log_file_path,
        rotation="10 MB",  # Giới hạn dung lượng 10MB mỗi file
        retention="14 days", # Giữ file log trong 14 ngày
        compression="zip", # Nén file cũ
        format=LOG_FORMAT,
        level=log_level,
    )

    return logger
