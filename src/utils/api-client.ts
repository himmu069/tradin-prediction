/**
 * Unified API Client for ChainScope / Whalepath Intelligence Suite
 * Provides resilience, timeout handling, and automatic JSON response parsing.
 */

export interface FetchOptions extends RequestInit {
  timeoutMs?: number;
  retries?: number;
}

export class ApiError extends Error {
  status: number;
  data: unknown;

  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

export async function apiClient<T>(url: string, options: FetchOptions = {}): Promise<T> {
  const { timeoutMs = 8000, retries = 2, ...fetchOptions } = options;

  let attempt = 0;
  let lastError: Error | null = null;

  while (attempt <= retries) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        ...fetchOptions,
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...fetchOptions.headers,
        },
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        let errorData: unknown;
        try {
          errorData = await response.json();
        } catch {
          errorData = await response.text();
        }
        throw new ApiError(`Request failed with status ${response.status}`, response.status, errorData);
      }

      return (await response.json()) as T;
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      const isAbort = (err as Error)?.name === 'AbortError';
      lastError = isAbort ? new Error(`Request timed out after ${timeoutMs}ms`) : (err as Error);

      if (attempt === retries) {
        break;
      }
      attempt++;
      // Exponential backoff delay
      await new Promise((res) => setTimeout(res, 200 * Math.pow(2, attempt)));
    }
  }

  throw lastError ?? new Error('Unknown network error occurred');
}

