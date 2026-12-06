import asyncio
import random
from time import perf_counter
from uuid import UUID
from loguru import logger
from app.grpc_server import ai_pb2, ai_pb2_grpc
from app.inference.chore_mapping import CHORE_CLASS_MAP


class AiServiceServicer(ai_pb2_grpc.AIServiceServicer):
    def __init__(self, engine, image_loader, settings):
        self.engine = engine
        self.image_loader = image_loader
        self.settings = settings
        self.active = None

    def response(self, **kwargs):
        return ai_pb2.AnalyzeImageResponse(modelVersion=getattr(self.engine, "version", "findkids-chore-v1"), **kwargs)

    async def _analyze(self, request):
        start = perf_counter()
        try:
            image = await self.image_loader.download(request.imageUrl)
        except Exception as error:
            logger.warning("AI review stage=download error_type={}", type(error).__name__)
            raise
        downloaded = perf_counter()
        logger.info("AI review stage=download duration_ms={:.0f}", (downloaded - start) * 1000)
        try:
            try:
                kwargs = {"language": "en"} if request.language == "en" and getattr(self.engine, "version", "") == "findkids-vision-v2" else {}
                result = await asyncio.to_thread(self.engine.analyze, image, request.choreType, **kwargs)
            except Exception as error:
                logger.warning("AI review stage=inference error_type={}", type(error).__name__)
                raise
            logger.info("AI review stage=inference duration_ms={:.0f}", (perf_counter() - downloaded) * 1000)
            return self.response(isApproved=result.is_approved, confidence=result.confidence,
                                 detectedLabel=result.detected_label, message=result.message,
                                 route=getattr(result, "route", ""), feedback=getattr(result, "feedback", ""),
                                 stateAnalysis=getattr(result, "analysis", ""),
                                 rubricVersion=getattr(self.engine, "rubric_version", ""),
                                 vlmModel=(self.settings.GEMINI_VLM_MODEL if self.settings.VLM_PROVIDER == "gemini"
                                           else self.settings.LOCAL_VLM_MODEL) if getattr(result, "route", "") == "VLM" else "")
        finally:
            image.close()

    async def AnalyzeImage(self, request, context):
        started = perf_counter()
        response = None
        chore_type = request.choreType if request.choreType in CHORE_CLASS_MAP else "UNSUPPORTED"
        try:
            correlation = str(UUID(request.submissionId))
        except (ValueError, AttributeError, TypeError):
            correlation = "-"
        try:
            if chore_type == "UNSUPPORTED":
                response = self.response(message="UNSUPPORTED_CHORE_TYPE")
            elif not self.engine.ready:
                response = self.response(message="AI_SERVICE_UNAVAILABLE")
            # Bounded admission: a timed-out request keeps its slot until inference finishes.
            elif self.active is not None and not self.active.done():
                response = self.response(message="AI_BUSY")
            else:
                self.active = asyncio.create_task(self._analyze(request))
                self.active.add_done_callback(lambda task: task.exception() if not task.cancelled() else None)
                try:
                    response = await asyncio.wait_for(asyncio.shield(self.active),
                                                      self.settings.AI_ANALYSIS_TIMEOUT_SECONDS)
                except asyncio.TimeoutError:
                    logger.warning("AI review stage=grpc_wait submission={} chore_type={} result=AI_TIMEOUT", correlation, chore_type)
                    response = self.response(message="AI_TIMEOUT")
                except Exception as error:
                    # Exception messages may contain provider payloads or signed URLs.
                    logger.warning("AI review stage=grpc_wait submission={} chore_type={} error_type={} result=AI_SERVICE_UNAVAILABLE",
                                   correlation, chore_type, type(error).__name__)
                    response = self.response(message="AI_SERVICE_UNAVAILABLE")
            return response
        finally:
            logger.info("AI review submission={} version={} route={} chore_type={} result={} approved={} confidence={:.3f} duration_ms={:.0f}",
                        correlation, response.modelVersion if response else "-", response.route if response else "-",
                        chore_type, response.message if response else "CANCELLED",
                        response.isApproved if response else False,
                        response.confidence if response else 0,
                        (perf_counter() - started) * 1000)

    async def HealthCheck(self, request, context):
        healthy = self.engine.ready
        if healthy and hasattr(self.engine, "vlm_ready"):
            healthy = await asyncio.to_thread(self.engine.vlm_ready)
        return ai_pb2.HealthCheckResponse(healthy=healthy, modelVersion=getattr(self.engine, "version", "findkids-chore-v1"))

    async def GenerateInsights(self, request, context):
        # This RPC was referenced by clients but never implemented. Do not fabricate insights.
        return ai_pb2.GenerateInsightsResponse(insightsJson="[]")

    async def GenerateFamilyRecap(self, request, context):
        """
        Sinh Bản tin Tối tổng hợp hoạt động trong ngày của gia đình.
        Tích hợp mô hình Gemini Flash Lite.
        """
        logger.info(f"Received request to GenerateFamilyRecap for family {request.familyId}")
        
        try:
            from google import genai
            from app.core.config import settings

            if not settings.AI_API_KEY or settings.AI_API_KEY == "YOUR_GEMINI_API_KEY_HERE":
                raise ValueError("Chưa cấu hình API Key (AI_API_KEY) trong .env")

            # Khởi tạo client mới (google-genai)
            client = genai.Client(api_key=settings.AI_API_KEY)
            
            prompt = f"""
            Đóng vai là một trợ lý ảo siêu dễ thương tên là Cú Mèo của gia đình.
            Hãy viết một đoạn tin nhắn ngắn (tối đa 3-4 câu), vui vẻ và khích lệ để gửi vào nhóm chat gia đình.
            Hôm nay gia đình đã hoàn thành {request.completedChoresCount} việc nhà và kiếm được {request.totalStarsEarned} Sao lấp lánh!
            """
            
            logger.info("Calling Gemini recap model...")
            response = client.models.generate_content(
                model=settings.GEMINI_RECAP_MODEL,
                contents=prompt,
            )
            
            recap_msg = response.text
            logger.info("Gemini generated recap successfully.")
            
        except Exception as e:
            logger.error(f"Error calling Gemini: {e}")
            # Fallback về Mock
            templates = [
                f"Bản tin tối: Hôm nay nhà mình đã hoàn thành xuất sắc {request.completedChoresCount} việc nhà, thu thập được {request.totalStarsEarned} Sao lấp lánh! 🌟 Quá tuyệt vời, cả nhà ngủ ngon nhé!",
                f"Cú Mèo báo cáo: Kỷ lục gia đình hôm nay là {request.completedChoresCount} nhiệm vụ và ẵm trọn {request.totalStarsEarned} Sao. Bố mẹ thưởng to cho bé nhé! 🦉"
            ]
            recap_msg = random.choice(templates)
        
        return ai_pb2.GenerateFamilyRecapResponse(
            recapMessage=recap_msg
        )

    async def DetectPromiseIntent(self, request, context):
        """
        Sử dụng Gemini để nhận diện ý định "Lời hứa phần thưởng" trong câu chat.
        """
        logger.info("Received promise intent request")
        try:
            from google import genai
            from google.genai import types
            from app.core.config import settings

            if not settings.AI_API_KEY or settings.AI_API_KEY == "YOUR_GEMINI_API_KEY_HERE":
                return ai_pb2.DetectPromiseIntentResponse(isPromise=False)

            client = genai.Client(api_key=settings.AI_API_KEY)
            
            prompt = f"""
            Bạn là một AI phân tích ngữ nghĩa câu chat tiếng Việt.
            Xác định xem câu chat sau đây có phải là một "Lời hứa phần thưởng" (ví dụ: nếu làm xong bài tập thì được đi chơi, hứa cho 10k, v.v) hay không.
            Nếu có, hãy trích xuất phần thưởng và số lượng Sao (Stars) mục tiêu nếu có (mặc định 0 nếu không nhắc đến Sao).
            
            Câu chat: "{request.content}"
            """
            
            # Yêu cầu trả về dạng JSON Structure
            response = client.models.generate_content(
                model=settings.GEMINI_CHAT_INTENT_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema={
                        "type": "object",
                        "properties": {
                            "isPromise": {"type": "boolean"},
                            "reward": {"type": "string", "description": "Tóm tắt ngắn gọn phần thưởng (VD: Đi Đầm Sen)"},
                            "targetStars": {"type": "integer", "description": "Số sao mục tiêu nếu có nhắc đến"}
                        },
                        "required": ["isPromise", "reward", "targetStars"]
                    }
                )
            )
            
            import json
            data = json.loads(response.text)
            logger.info("Promise intent analysis complete")
            
            return ai_pb2.DetectPromiseIntentResponse(
                isPromise=data.get('isPromise', False),
                reward=data.get('reward', ''),
                targetStars=data.get('targetStars', 0)
            )
            
        except Exception as e:
            logger.error(f"Error calling Gemini for intent: {e}")
            return ai_pb2.DetectPromiseIntentResponse(isPromise=False)
