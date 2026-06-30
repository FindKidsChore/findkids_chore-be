FROM python:3.10-slim

WORKDIR /app

# Khắc phục lỗi build C++ nếu có
RUN apt-get update && apt-get install -y gcc && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Chạy Gunicorn kết hợp Uvicorn Worker để quản lý tiến trình Production
CMD ["gunicorn", "main:app", "--workers", "4", "--worker-class", "uvicorn.workers.UvicornWorker", "--bind", "0.0.0.0:8000"]
