import api, { handleApiError } from './client';

export interface HealthCheckResponse {
  success: boolean;
  message: string;
  timestamp: string;
  environment: string;
}

export const checkHealth = async (): Promise<HealthCheckResponse> => {
  try {
    const response = await api.get<HealthCheckResponse>('/health');
    return response.data;
  } catch (error) {
    throw new Error(handleApiError(error));
  }
};
