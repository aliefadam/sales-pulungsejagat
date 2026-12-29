import axios from 'axios';

export interface LocationSearchResult {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

export async function searchLocations(query: string, signal?: AbortSignal): Promise<LocationSearchResult[]> {
  try {
    const response = await axios.get<{ data: LocationSearchResult[] }>('/api/locations/search', { params: { q: query }, signal });
    return response.data.data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 429) {
      throw new Error('Pencarian sedang sibuk. Coba lagi dalam beberapa detik.');
    }
    if (axios.isAxiosError(error) && error.response?.status === 502) {
      throw new Error('Layanan pencarian lokasi belum tersedia. Coba lagi nanti atau pilih titik pada peta.');
    }
    throw error;
  }
}
