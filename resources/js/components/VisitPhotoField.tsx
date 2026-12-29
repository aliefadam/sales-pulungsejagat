import { useEffect, useRef, useState } from 'react';
import { Button, Modal } from './ui';
import { prepareVisitPhoto } from '../services/visitPhoto';

export function VisitPhotoField({ value, onChange, maxPhotos = 3, subject = 'kunjungan' }: { value: File[]; onChange: (files: File[]) => void; maxPhotos?: number; subject?: string }) {
  const galleryRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [previews, setPreviews] = useState<string[]>([]);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const urls = value.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [value]);

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      void videoRef.current.play().catch(() => setError('Kamera tidak dapat diputar. Periksa izin kamera browser.'));
    }
  }, [cameraOpen]);

  useEffect(() => () => streamRef.current?.getTracks().forEach((track) => track.stop()), []);

  const closeCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOpen(false);
  };

  const openCamera = async () => {
    if (value.length >= maxPhotos) return;
    setError(null);
    if (!window.isSecureContext) {
      setError('Kamera memerlukan HTTPS atau localhost. Buka situs melalui HTTPS lalu coba lagi.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Browser ini tidak menyediakan akses kamera. Periksa izin kamera atau gunakan browser terbaru.');
      return;
    }
    try {
      streamRef.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      setCameraOpen(true);
    } catch (reason) {
      const name = reason instanceof DOMException ? reason.name : '';
      setError(name === 'NotAllowedError' ? 'Izin kamera ditolak. Izinkan kamera untuk situs ini lalu coba lagi.' : name === 'NotFoundError' ? 'Kamera tidak ditemukan pada perangkat ini.' : 'Kamera tidak dapat dibuka. Pastikan kamera tidak sedang dipakai aplikasi lain.');
    }
  };

  const capture = async () => {
    const video = videoRef.current;
    if (!video?.videoWidth || !video.videoHeight) {
      setError('Kamera belum siap. Coba lagi sebentar.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.8));
    if (!blob) {
      setError('Foto tidak dapat diambil. Coba lagi.');
      return;
    }
    closeCamera();
    await pick([new File([blob], `foto-${subject}.jpg`, { type: 'image/jpeg' })]);
  };

  const pick = async (files: File[]) => {
    if (files.length === 0 || processing) return;
    const remaining = maxPhotos - value.length;
    if (remaining <= 0) {
      setError(`Maksimal ${maxPhotos} foto ${subject}.`);
      return;
    }
    setProcessing(true);
    setError(files.length > remaining ? `Maksimal ${maxPhotos} foto. ${remaining} foto pertama akan ditambahkan.` : null);
    try {
      const prepared = await Promise.all(files.slice(0, remaining).map(prepareVisitPhoto));
      onChange([...value, ...prepared]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Foto tidak dapat diproses.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2.5">
        <Button type="button" variant="outline" icon="camera" loading={processing} disabled={value.length >= maxPhotos} onClick={() => { void openCamera(); }}>Kamera</Button>
        <Button type="button" variant="secondary" icon="picture" disabled={processing || value.length >= maxPhotos} onClick={() => galleryRef.current?.click()}>Galeri</Button>
        <input ref={galleryRef} type="file" accept="image/*" multiple={maxPhotos > 1} className="hidden" tabIndex={-1} aria-hidden="true" onChange={(event) => { void pick(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
        <span className="text-xs text-slate-500">{value.length}/{maxPhotos} foto</span>
      </div>
      {previews.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2.5">
          {previews.map((url, index) => (
            <div key={url} className="relative rounded-xl border border-slate-200 bg-slate-50 p-1.5">
              <img src={url} alt={`Pratinjau foto ${subject} ${index + 1}`} className="h-20 w-20 rounded-lg object-cover" />
              <button type="button" onClick={() => onChange(value.filter((_, i) => i !== index))} aria-label={`Hapus foto ${index + 1}`} className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-rose-600 text-xs text-white shadow-sm hover:bg-rose-700">×</button>
            </div>
          ))}
        </div>
      )}
      {error && <p className="mt-2 text-xs font-medium text-rose-600" role="alert">{error}</p>}
      <Modal open={cameraOpen} onClose={closeCamera} title={`Ambil foto ${subject}`} subtitle="Arahkan kamera ke outlet lalu ambil foto." size="sm" footer={<><Button variant="secondary" onClick={closeCamera}>Batal</Button><Button icon="camera" onClick={() => { void capture(); }}>Ambil Foto</Button></>}>
        <video ref={videoRef} autoPlay muted playsInline className="aspect-[4/3] w-full rounded-xl bg-slate-900 object-cover" />
      </Modal>
    </div>
  );
}
