import { Injectable, Inject, OnModuleInit, Logger } from '@nestjs/common';
import type { ClientGrpc } from '@nestjs/microservices';
import { Observable, lastValueFrom } from 'rxjs';

export interface AnalyzeImageRequest {
  imageUrl: string;
  choreType: string;
}

export interface AnalyzeImageResponse {
  isApproved: boolean;
  confidence: number;
  message: string;
}

interface AiGrpcService {
  analyzeImage(data: AnalyzeImageRequest): Observable<AnalyzeImageResponse>;
}

@Injectable()
export class AiService implements OnModuleInit {
  private readonly logger = new Logger(AiService.name);
  private aiGrpcService: AiGrpcService;

  constructor(@Inject('AI_PACKAGE') private client: ClientGrpc) {}

  onModuleInit() {
    this.aiGrpcService = this.client.getService<AiGrpcService>('AIService');
  }

  async analyzeChoreImage(
    imageUrl: string,
    choreType: string,
  ): Promise<AnalyzeImageResponse> {
    try {
      this.logger.log(`Sending image to AI for analysis: ${imageUrl}`);
      const result = await lastValueFrom(
        this.aiGrpcService.analyzeImage({ imageUrl, choreType }),
      );
      this.logger.log(
        `AI Result: Approved=${result.isApproved}, Confidence=${result.confidence}`,
      );
      return result;
    } catch (error) {
      this.logger.error(`Failed to analyze image via gRPC: ${error.message}`);
      // Fallback response if AI is down
      return {
        isApproved: false,
        confidence: 0,
        message: 'AI Service is unavailable. Needs manual review.',
      };
    }
  }
}
