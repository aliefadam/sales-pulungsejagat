import type { Visit } from '../types';
import { visitPhotoIds, visitPhotoUrl } from '../services/visitPhoto';

export function VisitPhotoThumbnails({ visit }: { visit: Visit }) {
  const ids = visitPhotoIds(visit);
  if (ids.length === 0) return <span className="text-xs text-slate-400">-</span>;

  return (
    <div className="flex items-center gap-1.5">
      {ids.map((id, index) => (
        <a key={id} href={visitPhotoUrl(id)} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()} aria-label={`Lihat foto kunjungan ${index + 1}`}>
          <img src={visitPhotoUrl(id)} alt={`Foto kunjungan ${index + 1}`} className="h-10 w-10 rounded-lg object-cover" />
        </a>
      ))}
    </div>
  );
}
