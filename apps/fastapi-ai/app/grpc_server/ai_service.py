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
    """
    async def AnalyzeImage(self, request, context):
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
                
                # Logic xác định Approval (Ví dụ: Nếu YOLO detect được vật thể nào đó)
                # Trong thực tế, cần huấn luyện model riêng cho việc nhà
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
