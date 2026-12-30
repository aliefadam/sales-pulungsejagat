import axios, { type AxiosRequestConfig } from 'axios';

// Laravel rotates its session token on login/logout. Always use the current token
// for auth requests, including when switching accounts without reloading the page.
export async function postWithFreshCsrf<T = unknown>(url: string, data?: unknown, config?: AxiosRequestConfig): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await axios.get<{ token: string }>('/api/auth/csrf', config);
    try {
      const result = await axios.post<T>(url, data, { ...config, headers: { ...config?.headers, 'X-CSRF-TOKEN': response.data.token } });
      return result.data;
    } catch (error) {
      if (attempt === 0 && axios.isAxiosError(error) && error.response?.status === 419) continue;
      throw error;
    }
  }
  throw new Error('Sesi tidak dapat diperbarui. Muat ulang halaman lalu coba lagi.');
}
