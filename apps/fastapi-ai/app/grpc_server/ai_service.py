import random
import os
import urllib.request
from ultralytics import YOLO
import app.grpc_server.ai_pb2 as ai_pb2
import app.grpc_server.ai_pb2_grpc as ai_pb2_grpc
from app.core.logger import setup_logging

logger = setup_logging()

# Khởi tạo model YOLOv8n (nếu chưa có sẽ tự down)
MODEL_PATH = "yolov8n.pt"
try:
    model = YOLO(MODEL_PATH)
    logger.info(f"Loaded YOLO model from {MODEL_PATH}")
except Exception as e:
    logger.error(f"Error loading YOLO model: {e}")
    model = None

class AiServiceServicer(ai_pb2_grpc.AIServiceServicer):
    """
    gRPC Servicer xử lý các request phân tích hình ảnh từ NestJS Core.
    Sử dụng kiến trúc Microservices để cô lập khối lượng tính toán (CPU Bound) của AI
    khỏi luồng xử lý IO (I/O Bound) của API Node.js.
    """
    async def AnalyzeImage(self, request, context):
        """
        Hàm chính nhận ảnh việc nhà và đưa qua mô hình AI (YOLOv8) để phân tích.
        
        Quy trình xử lý (Call Flow):
        1. Nhận URL ảnh từ NestJS qua gRPC request.
        2. Tải ảnh tạm thời xuống bộ nhớ cục bộ bằng urllib.
        3. Đưa ảnh qua mô hình YOLOv8 để nhận diện đối tượng (Object Detection).
        4. Tính toán độ tin cậy (Confidence Score) của Bounding Box cao nhất.
        5. Đưa ra quyết định:
           - Tự động duyệt (Approved) nếu Confidence > 0.6.
           - Đẩy về cho Phụ huynh duyệt tay nếu thấp hơn.
        6. Dọn dẹp tệp ảnh tạm thời để tránh tràn ổ cứng.
        
        Cơ chế Fallback (An toàn): Nếu AI sập (model None), hệ thống vẫn trả kết quả 
        (Mock) thay vì làm gãy (Crash) phía NodeJS REST API.
        """
        logger.info(f"Received request to analyze chore image: {request.choreType} with URL: {request.imageUrl}")
        
        is_approved = False
        confidence = 0.0
        message = "Không nhận diện được nội dung hợp lệ."
        
        # Nếu không có URL hợp lệ
        if not request.imageUrl or not request.imageUrl.startswith("http"):
            return ai_pb2.AnalyzeImageResponse(
                isApproved=False,
                confidence=0.0,
                message="URL hình ảnh không hợp lệ."
            )
            
        # Download hình ảnh tạm thời
        temp_img_path = "temp_chore_img.jpg"
        try:
            urllib.request.urlretrieve(request.imageUrl, temp_img_path)
            
            if model:
                # Thực hiện predict bằng YOLOv8
                results = model(temp_img_path)
                
                # Logic xác định Approval:
                # Trong thực tế, AI Model (YOLO) cần được huấn luyện Fine-Tuning với tệp dữ liệu hình ảnh 
                # việc nhà thực tế (VD: Chổi quét, Bát đĩa rửa, Giường xếp gọn).
                # Tại đây sử dụng mô hình mẫu YOLOv8n để kiểm chứng kiến trúc Pipeline.
                if len(results) > 0 and len(results[0].boxes) > 0:
                    # Lấy bounding box có confidence cao nhất
                    best_box = max(results[0].boxes, key=lambda b: float(b.conf[0]))
                    confidence = float(best_box.conf[0])
                    
                    if confidence > 0.6:
                        is_approved = True
                        message = f"Phân tích hoàn tất. Tìm thấy đối tượng với độ tin cậy {confidence:.2f}"
                    elif confidence > 0.3:
                        is_approved = False
                        message = f"Độ tin cậy thấp ({confidence:.2f}). Cần phụ huynh duyệt lại."
                    else:
                        is_approved = False
                        message = "AI không chắc chắn về hình ảnh này."
                else:
                    is_approved = False
                    message = "Không phát hiện đối tượng liên quan trong ảnh."
            else:
                # Fallback MOCK logic nếu không load được model
                logger.warning("YOLO model not loaded, using Mock fallback logic.")
                confidence = random.uniform(0.1, 0.99)
                is_approved = confidence > 0.6
                message = "Mock feedback."
                
            os.remove(temp_img_path)
            
        except Exception as e:
            logger.error(f"Error processing image {request.imageUrl}: {e}")
            message = "Lỗi trong quá trình xử lý hình ảnh."

        logger.info(f"Result - Approved: {is_approved}, Confidence: {confidence:.2f}")

        return ai_pb2.AnalyzeImageResponse(
            isApproved=is_approved,
            confidence=confidence,
            message=message
        )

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
            
            logger.info("Calling Gemini 3.5 Flash Lite API...")
            response = client.models.generate_content(
                model='gemini-3.5-flash-lite',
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
        logger.info(f"Received request to DetectPromiseIntent for content: {request.content}")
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
                model='gemini-2.5-flash',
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
            logger.info(f"Gemini intent result: {data}")
            
            return ai_pb2.DetectPromiseIntentResponse(
                isPromise=data.get('isPromise', False),
                reward=data.get('reward', ''),
                targetStars=data.get('targetStars', 0)
            )
            
        except Exception as e:
            logger.error(f"Error calling Gemini for intent: {e}")
            return ai_pb2.DetectPromiseIntentResponse(isPromise=False)
