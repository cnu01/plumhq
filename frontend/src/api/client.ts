import axios, { AxiosError } from 'axios';

const BASE_URL = 'http://localhost:5001';

const api = axios.create({
  baseURL: BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

export interface ApiError {
  message: string;
  errors?: string[];
}

export const handleApiError = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    const axiosError = error as AxiosError<ApiError>;
    const message = axiosError.response?.data?.message || axiosError.message || 'An error occurred';
    const errors = axiosError.response?.data?.errors;
    if (errors && errors.length > 0) {
      return `${message}: ${errors.join(', ')}`;
    }
    return message;
  }
  return 'An unexpected error occurred';
};

export default api;
