import random
import ai_pb2
import ai_pb2_grpc

class AiServiceServicer(ai_pb2_grpc.AiServiceServicer):
    """
    gRPC Servicer xử lý các request phân tích hình ảnh từ NestJS Core.
    """
    async def AnalyzeChoreImage(self, request, context):
        """
        Nhận hình ảnh chứng minh việc nhà, phân tích và trả về kết quả Đạt/Không đạt.
        Hiện tại đang sử dụng logic Mock (sinh số ngẫu nhiên).
        
        Args:
            request: Chứa image_url và chore_type.
            context: gRPC context.
            
        Returns:
            AnalyzeResponse: Gồm success (bool), score (float), và feedback (string).
        """
        # MOCK IMPLEMENTATION
        # In a real scenario, this would use a ML model to analyze the image
        print(f"Received request to analyze chore image: {request.chore_type} with URL: {request.image_url}")
        
        # 80% pass rate
        success = random.random() < 0.8
        
        score = random.uniform(0.7, 1.0) if success else random.uniform(0.1, 0.4)
        
        feedback = "Ảnh hợp lệ, công việc đã hoàn thành tốt!" if success else "Ảnh chưa rõ ràng hoặc công việc chưa hoàn thành. Vui lòng chụp lại."

        print(f"Result - Success: {success}, Score: {score:.2f}")

        return ai_pb2.AnalyzeResponse(
            success=success,
            score=score,
            feedback=feedback
        )
