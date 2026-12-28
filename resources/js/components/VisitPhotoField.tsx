import { useEffect, useRef, useState } from 'react';
import { Button, Modal } from './ui';
import { prepareVisitPhoto } from '../services/visitPhoto';

export function VisitPhotoField({ value, onChange }: { value: File | null; onChange: (file: File | null) => void }) {
  const galleryRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!value) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(value);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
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
    await pick(new File([blob], 'foto-kunjungan.jpg', { type: 'image/jpeg' }));
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setProcessing(true);
    setError(null);
    try {
      onChange(await prepareVisitPhoto(file));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Foto tidak dapat diproses.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2.5">
        <Button type="button" variant="outline" icon="camera" loading={processing} onClick={() => { void openCamera(); }}>Kamera</Button>
        <Button type="button" variant="secondary" icon="picture" disabled={processing} onClick={() => galleryRef.current?.click()}>Galeri</Button>
        <input ref={galleryRef} type="file" accept="image/*" className="hidden" tabIndex={-1} aria-hidden="true" onChange={(event) => { void pick(event.target.files?.[0]); event.target.value = ''; }} />
      </div>
      {preview && (
        <div className="mt-3 flex w-fit items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-2">
          <img src={preview} alt="Pratinjau foto kunjungan" className="h-20 w-20 rounded-lg object-cover" />
          <div className="min-w-0 pr-1">
            <p className="text-xs font-semibold text-slate-700">Foto siap disimpan</p>
            <p className="mt-0.5 text-[11px] text-slate-500">{Math.ceil((value?.size ?? 0) / 1024)} KB</p>
            <button type="button" onClick={() => onChange(null)} className="mt-1 text-xs font-semibold text-rose-600 hover:underline">Hapus foto</button>
          </div>
        </div>
      )}
      {error && <p className="mt-2 text-xs font-medium text-rose-600" role="alert">{error}</p>}
      <Modal open={cameraOpen} onClose={closeCamera} title="Ambil foto kunjungan" subtitle="Arahkan kamera ke outlet lalu ambil foto." size="sm" footer={<><Button variant="secondary" onClick={closeCamera}>Batal</Button><Button icon="camera" onClick={() => { void capture(); }}>Ambil Foto</Button></>}>
        <video ref={videoRef} autoPlay muted playsInline className="aspect-[4/3] w-full rounded-xl bg-slate-900 object-cover" />
      </Modal>
    </div>
  );
}
