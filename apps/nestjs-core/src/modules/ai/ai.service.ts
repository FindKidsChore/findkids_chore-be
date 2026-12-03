import { Injectable, Inject, OnModuleInit, Logger } from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { Observable, lastValueFrom, timeout } from 'rxjs';
import { ConfigService } from '@nestjs/config';

export const PAUSED_AI_CHORE_TYPES = new Set([
  'CLEAN_ROOM',
  'FEED_PET',
  'FOLD_CLOTHES',
  'TAKE_OUT_TRASH',
]);
export const COCO_TARGET_LABELS: Record<string, readonly string[]> = {
  MAKE_BED: ['bed'],
  CLEAN_DESK: ['dining table'],
  WASH_DISHES: ['bowl', 'cup', 'sink'],
};

export interface AnalyzeImageRequest {
  language?: 'vi' | 'en';
  submissionId?: string;
  imageUrl: string;
  choreType: string;
}

export interface AnalyzeImageResponse {
  route?: string;
  feedback?: string;
  stateAnalysis?: string;
  rubricVersion?: string;
  vlmModel?: string;
  detectedLabel?: string;
  modelVersion?: string;
  isApproved: boolean;
  confidence: number;
  message: string;
}

export interface GenerateInsightsRequest {
  data: string;
}

export interface GenerateInsightsResponse {
  insightsJson: string;
}

export interface GenerateFamilyRecapRequest {
  familyId: string;
  completedChoresCount: number;
  totalStarsEarned: number;
}

export interface GenerateFamilyRecapResponse {
  recapMessage: string;
}

interface AiGrpcService {
  analyzeImage(data: AnalyzeImageRequest): Observable<AnalyzeImageResponse>;
  generateInsights(
    data: GenerateInsightsRequest,
  ): Observable<GenerateInsightsResponse>;
  generateFamilyRecap(
    data: GenerateFamilyRecapRequest,
  ): Observable<GenerateFamilyRecapResponse>;
}

/**
 * Service đảm nhiệm việc giao tiếp với AI Microservice thông qua giao thức gRPC.
 * Cung cấp các chức năng chấm điểm việc nhà (YOLOv8) và sinh nhận xét tổng quan (LLM).
 */
@Injectable()
export class AiService implements OnModuleInit {
  private readonly logger = new Logger(AiService.name);
  private aiGrpcService: AiGrpcService;

  constructor(
    @Inject('AI_PACKAGE') private client: ClientGrpc,
    private config: ConfigService,
  ) {}

  get approvalThreshold(): number {
    return this.config.get<number>('AI_APPROVAL_THRESHOLD', 0.8);
  }
  get twoTierEnabled(): boolean {
    return (
      String(this.config.get('TWO_TIER_VISION', 'false')).toLowerCase() ===
      'true'
    );
  }
  isTwoTierTypeEnabled(type: string): boolean {
    return (
      !PAUSED_AI_CHORE_TYPES.has(type) &&
      this.config
        .get<string>('TWO_TIER_CHORE_TYPES', 'MAKE_BED,CLEAN_DESK,WASH_DISHES')
        .split(',')
        .some((t) => t.trim() === type)
    );
  }
  private failures = 0;
  private retryAt = 0;
  private probing = false;
  private get requestTimeout(): number {
    return this.config.get<number>('AI_REQUEST_TIMEOUT_MS', 10000);
  }

  /**
   * Khởi tạo kết nối gRPC tới AI Service khi module được load.
   */
  onModuleInit() {
    this.aiGrpcService = this.client.getService<AiGrpcService>('AIService');
  }

  /**
   * Phân tích hình ảnh minh chứng việc nhà bằng mô hình AI (YOLOv8).
   * Gửi URL ảnh và loại công việc sang AI Microservice, nhận về kết quả đánh giá (Duyệt hay không, độ tin cậy).
   *
   * @param imageUrl - URL ảnh minh chứng (thường là link AWS S3 Presigned hoặc CloudFront).
   * @param choreType - Loại công việc nhà (ví dụ: LAU_NHA, RUA_BAT) để AI nạp model weight tương ứng.
   * @returns {Promise<AnalyzeImageResponse>} Kết quả phân tích (isApproved, confidence, message).
   */
  async analyzeChoreImage(
    imageUrl: string,
    choreType: string,
    submissionId?: string,
    language?: 'vi' | 'en',
  ): Promise<AnalyzeImageResponse> {
    if (PAUSED_AI_CHORE_TYPES.has(choreType)) {
      return {
        isApproved: false,
        confidence: 0,
        message: 'UNSUPPORTED_CHORE_TYPE',
      };
    }
    const unavailable = {
      isApproved: false,
      confidence: 0,
      message: 'AI_SERVICE_UNAVAILABLE',
    };
    if (this.retryAt > Date.now() || this.probing) return unavailable;
    if (this.retryAt) this.probing = true;
    try {
      this.logger.debug('Sending chore proof for AI analysis');
      const result = await lastValueFrom(
        this.aiGrpcService
          .analyzeImage({ imageUrl, choreType, submissionId, ...(language && { language }) })
          .pipe(timeout(this.requestTimeout)),
      );
      this.logger.log(
        `AI Result: Approved=${result.isApproved}, Confidence=${result.confidence}`,
      );
      if (
        !Number.isFinite(result.confidence) ||
        result.confidence < 0 ||
        result.confidence > 1
      ) {
        throw new Error('Invalid AI confidence');
      }
      if (['AI_TIMEOUT', 'AI_SERVICE_UNAVAILABLE'].includes(result.message))
        throw new Error('AI unavailable');
      this.failures = 0;
      this.retryAt = 0;
      return result;
    } catch {
      if (++this.failures >= 3) this.retryAt = Date.now() + 15000;
      this.logger.warn('AI analysis unavailable; manual review required');
      // Fallback response if AI is down
      return {
        isApproved: false,
        confidence: 0,
        message: 'AI_SERVICE_UNAVAILABLE',
      };
    } finally {
      this.probing = false;
    }
  }

  /**
   * Sinh nhận xét và lời khuyên tổng quan (Insights) cho phụ huynh dựa trên dữ liệu thống kê.
   * Gửi dữ liệu thô sang AI Microservice (LLM) để phân tích và trả về cấu trúc JSON Insights.
   *
   * @param promptData - Dữ liệu thống kê dạng chuỗi (thường là JSON stringified) về hoạt động của các bé.
   * @returns {Promise<string>} Chuỗi JSON chứa mảng các nhận xét và gợi ý từ AI.
   */
  async generateDashboardInsights(promptData: string): Promise<string> {
    try {
      this.logger.log(`Sending dashboard data to AI for insights generation`);
      const result = await lastValueFrom(
        this.aiGrpcService
          .generateInsights({ data: promptData })
          .pipe(timeout(this.requestTimeout)),
      );
      this.logger.log(`AI Insights generated successfully`);
      return result.insightsJson;
    } catch {
      // Fallback mocked response
      return JSON.stringify([
        {
          childId: 'mock',
          type: 'SUGGESTION',
          message: 'AI Service is unavailable. This is a fallback insight.',
        },
      ]);
    }
  }

  /**
   * Gọi AI để sinh Bản tin gia đình lúc 21h.
   */
  async generateFamilyRecap(
    familyId: string,
    completedChoresCount: number,
    totalStarsEarned: number,
  ): Promise<string> {
    try {
      this.logger.log(`Requesting Family Recap for family ${familyId}`);
      const result = await lastValueFrom(
        this.aiGrpcService
          .generateFamilyRecap({
            familyId,
            completedChoresCount,
            totalStarsEarned,
          })
          .pipe(timeout(this.requestTimeout)),
      );
      return result.recapMessage;
    } catch (error) {
      this.logger.error(
        `Failed to generate family recap via gRPC: ${error.message}`,
      );
      return `🎉 Chúc mừng gia đình mình đã hoàn thành ${completedChoresCount} việc nhà và nhận được ${totalStarsEarned} Sao hôm nay!`;
    }
  }
}
