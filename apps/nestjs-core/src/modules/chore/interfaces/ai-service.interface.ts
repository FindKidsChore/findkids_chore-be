import { Observable } from 'rxjs';

export interface AnalyzeChoreImageRequest {
  image_url: string;
  chore_type: string;
}

export interface AnalyzeChoreImageResponse {
  success: boolean;
  score: number;
  feedback: string;
}

export interface AiService {
  analyzeChoreImage(
    request: AnalyzeChoreImageRequest,
  ): Observable<AnalyzeChoreImageResponse>;
}
