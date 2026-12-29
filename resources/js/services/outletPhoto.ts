import axios from 'axios';

export const outletPhotoUrl = (id: string) => `/api/outlet-photos/${encodeURIComponent(id)}`;

export async function uploadOutletPhoto(file: File): Promise<string> {
  const body = new FormData();
  body.append('photo', file);
  const response = await axios.post<{ data: { id: string } }>('/api/outlet-photos', body);
  return response.data.data.id;
}
