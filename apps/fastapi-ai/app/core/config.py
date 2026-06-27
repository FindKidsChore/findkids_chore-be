import os
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    ENV: str = "dev"
    AI_API_KEY: str
    REDIS_HOST: str = "localhost"
    REDIS_PORT: int = 6379

    class Config:
        # Pydantic sẽ tự động nạp biến môi trường từ .env nếu chạy local
        env_file = ".env" if os.path.exists(".env") else None

settings = Settings()
