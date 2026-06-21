import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import axios, { type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import { useAuthStore } from '@/stores/authStore';

const mockPost = vi.fn();
vi.mock('axios', async () => {
  const real = await vi.importActual<typeof import('axios')>('axios');
  return {
    ...real,
    default: {
      ...real.default,
      post: (...args: unknown[]) => mockPost(...args),
      create: real.default.create.bind(real.default),
    },
  };
});

/** Pull the first request interceptor handler, throwing if none registered. */
function getRequestHandler(apiClient: AxiosInstance) {
  const handlers = apiClient.interceptors.request.handlers ?? [];
  const fulfilled = handlers[0]?.fulfilled;
  if (!fulfilled) throw new Error('No request interceptor registered');
  return fulfilled;
}

describe('auth interceptor', () => {
  beforeEach(() => {
    mockPost.mockReset();
    useAuthStore.setState({ accessToken: 'expired-token', user: null });
  });

  afterEach(() => {
    useAuthStore.setState({ accessToken: null, user: null });
  });

  it('attaches Authorization header when access token is present', async () => {
    const { apiClient } = await import('@/api/client');
    const handler = getRequestHandler(apiClient);
    const set = vi.fn();
    const config = { headers: { set } } as unknown as InternalAxiosRequestConfig;
    handler(config);
    expect(set).toHaveBeenCalledWith('Authorization', 'Bearer expired-token');
  });

  it('does not attach Authorization when no token', async () => {
    useAuthStore.setState({ accessToken: null, user: null });
    const { apiClient } = await import('@/api/client');
    const handler = getRequestHandler(apiClient);
    const set = vi.fn();
    const config = { headers: { set } } as unknown as InternalAxiosRequestConfig;
    handler(config);
    expect(set).not.toHaveBeenCalled();
  });
});

// Re-import axios to avoid TS6133 (used in the mock setup only)
void axios;
