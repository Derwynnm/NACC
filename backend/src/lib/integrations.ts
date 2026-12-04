import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios';
import { setTimeout as delay } from 'node:timers/promises';
import { ApiError, invalidProviderResponse } from './api';

export const providerOptions = {
  timeout: 4000,
  maxRedirects: 0,
  maxContentLength: 8 * 1024 * 1024,
};

const retryable = new Set([408, 429, 500, 502, 503, 504]);

export async function request<T>(client: AxiosInstance, provider: string, options: AxiosRequestConfig): Promise<T> {
  const attempts = !options.method || options.method.toUpperCase() === 'GET' ? 3 : 1;
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await client.request<T>({ signal: AbortSignal.timeout(4500), ...options });
      return response.data;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      const upstreamStatus = axios.isAxiosError(error) ? error.response?.status : undefined;
      if (attempt + 1 === attempts || options.signal?.aborted || (upstreamStatus && !retryable.has(upstreamStatus))) {
        const timeout = options.signal?.aborted || upstreamStatus === 408 || upstreamStatus === 504 ||
          (axios.isAxiosError(error) && ['ECONNABORTED', 'ETIMEDOUT', 'ERR_CANCELED'].includes(error.code ?? ''));
        if (timeout) throw new ApiError(504, 'PROVIDER_TIMEOUT', `${provider} request timed out`, upstreamStatus);
        throw new ApiError(502, 'PROVIDER_UNAVAILABLE', `${provider} request failed`, upstreamStatus);
      }
      const retryAfter = axios.isAxiosError(error) ? error.response?.headers['retry-after'] : undefined;
      const seconds = Number(retryAfter);
      const requestedWait = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(String(retryAfter)) - Date.now();
      const backoff = 150 * 2 ** attempt + Math.floor(Math.random() * 100);
      await delay(Math.min(2000, Math.max(backoff, requestedWait || 0)));
    }
  }
}

export class TtlCache {
  private values = new Map<string, { expires: number; value: unknown }>();
  private pending = new Map<string, Promise<unknown>>();

  constructor(private ttl: number, private capacity = 128) {}

  get<T>(key: string, load: () => Promise<T>): Promise<T> {
    const cached = this.values.get(key);
    if (cached && cached.expires > Date.now()) return Promise.resolve(cached.value as T);
    const current = this.pending.get(key);
    if (current) return current as Promise<T>;
    if (this.pending.size >= this.capacity) {
      throw new ApiError(503, 'PROVIDER_BUSY', 'Too many integration requests');
    }
    const task = Promise.resolve().then(load).then(value => {
      this.values.delete(key);
      if (this.values.size >= this.capacity) this.values.delete(this.values.keys().next().value!);
      this.values.set(key, { expires: Date.now() + this.ttl, value });
      return value;
    }).finally(() => this.pending.delete(key));
    this.pending.set(key, task);
    return task;
  }

}

export const MAX_PAGES = 200;

export function assertPage<T>(value: unknown, provider: string): asserts value is T[] {
  if (!Array.isArray(value) || value.some(item => !item || typeof item !== 'object')) {
    throw invalidProviderResponse(provider);
  }
}

export function pageLimit(provider: string): never {
  throw new ApiError(502, 'PAGINATION_LIMIT', `${provider} exceeded the pagination limit`);
}
