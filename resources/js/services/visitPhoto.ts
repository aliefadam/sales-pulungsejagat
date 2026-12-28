import axios from 'axios';
import type { Visit } from '../types';

export const visitPhotoUrl = (id: string) => `/api/visit-photos/${encodeURIComponent(id)}`;
export const visitPhotoIds = (visit: Pick<Visit, 'photoId' | 'photoIds'>): string[] => visit.photoIds?.length ? visit.photoIds : visit.photoId ? [visit.photoId] : [];

export async function uploadVisitPhoto(file: File): Promise<string> {
  const body = new FormData();
  body.append('photo', file);
  const response = await axios.post<{ data: { id: string } }>('/api/visit-photos', body);
  return response.data.data.id;
}

export async function prepareVisitPhoto(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) throw new Error('Pilih berkas gambar untuk foto kunjungan.');
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Foto tidak dapat dibuka. Coba foto lain.'));
      image.src = url;
    });
    const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Perangkat tidak dapat memproses foto.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
      (result) => result ? resolve(result) : reject(new Error('Foto tidak dapat diproses.')),
      'image/jpeg',
      0.8,
    ));
    if (blob.size > 4 * 1024 * 1024) throw new Error('Ukuran foto terlalu besar. Coba foto lain.');
    return new File([blob], 'foto-kunjungan.jpg', { type: 'image/jpeg' });
  } finally {
    URL.revokeObjectURL(url);
  }
}
