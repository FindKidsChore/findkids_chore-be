from pathlib import Path
from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    ENV: str = "dev"
    AI_API_KEY: str = ""
    REDIS_HOST: str = "localhost"
    REDIS_PORT: int = 6379
    YOLO_MODEL_PATH: str = "models/findkids-chore-v1.pt"
    YOLO_DEVICE: str = "cpu"
    TWO_TIER_VISION: bool = False
    OBJECT_MODEL_PATH: str = "models/findkids-chore-v1.pt"
    VLM_PROVIDER: str = "gemini"
    GEMINI_VLM_MODEL: str = "gemini-2.5-flash-lite"
    GEMINI_RECAP_MODEL: str = "gemini-3.5-flash-lite"
    GEMINI_CHAT_INTENT_MODEL: str = "gemini-2.5-flash"
    LOCAL_VLM_PORT: int = Field(8080, ge=1, le=65535)
    LOCAL_VLM_MODEL: str = "Qwen2-VL-2B-Instruct"
    YOLO_DETECTION_THRESHOLD: float = Field(0.5, gt=0, le=1)
    AI_APPROVAL_THRESHOLD: float = Field(0.8, gt=0, le=1)
    AI_GRPC_PORT: int = Field(50051, ge=1, le=65535)
    ALLOWED_IMAGE_HOSTS: str = ""
    MAX_IMAGE_SIZE_MB: int = Field(10, ge=1, le=20)
    MAX_IMAGE_PIXELS: int = Field(20000000, ge=1, le=40000000)
    IMAGE_DOWNLOAD_TIMEOUT_SECONDS: float = Field(5, gt=0, le=30)
    AI_ANALYSIS_TIMEOUT_SECONDS: float = Field(10, gt=0, le=60)

    model_config = SettingsConfigDict(
        env_file=(ROOT.parent.parent / ".env", ROOT / ".env"), extra="ignore"
    )

    @model_validator(mode="after")
    def thresholds(self):
        if self.VLM_PROVIDER not in ("gemini", "local"):
            raise ValueError("VLM_PROVIDER must be gemini or local")
        if self.YOLO_DETECTION_THRESHOLD > self.AI_APPROVAL_THRESHOLD:
            raise ValueError("Detection threshold must not exceed approval threshold")
        return self


settings = Settings()
