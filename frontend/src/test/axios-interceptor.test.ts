import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import axios from 'axios';
import { useAuthStore } from '@/stores/authStore';

// Mock the refresh endpoint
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

describe('auth interceptor', () => {
  beforeEach(() => {
    mockPost.mockReset();
    useAuthStore.setState({ accessToken: 'expired-token', user: null });
  });

  afterEach(() => {
    useAuthStore.setState({ accessToken: null, user: null });
  });

  it('attaches Authorization header when access token is present', async () => {
    // Re-import to get a fresh client bound to the mocked axios module
    const { apiClient } = await import('@/api/client');
    const handler = apiClient.interceptors.request.handlers[0]?.fulfilled;
    expect(handler).toBeDefined();
    const config = { headers: { set: vi.fn() } } as unknown as Parameters<NonNullable<typeof handler>>[0];
    handler!(config);
    // The token should be set on the header
    expect((config.headers.set as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]).toBe('Authorization');
    expect((config.headers.set as ReturnType<typeof vi.fn>).mock.calls[0]?.[1]).toBe('Bearer expired-token');
  });

  it('does not attach Authorization when no token', async () => {
    useAuthStore.setState({ accessToken: null, user: null });
    const { apiClient } = await import('@/api/client');
    const handler = apiClient.interceptors.request.handlers[0]?.fulfilled;
    const config = { headers: { set: vi.fn() } } as unknown as Parameters<NonNullable<typeof handler>>[0];
    handler!(config);
    expect((config.headers.set as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });
});
