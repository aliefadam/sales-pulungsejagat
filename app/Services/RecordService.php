<?php

namespace App\Services;

use App\Models\AppRecord;
use Illuminate\Support\Facades\DB;

class RecordService
{
    public function all(?string $collection = null): array
    {
        return AppRecord::query()
            ->whereNull('deleted_at')
            ->when($collection, fn ($query) => $query->where('collection', $collection))
            ->get()
            ->groupBy('collection')
            ->map(fn ($rows) => $rows->map(fn (AppRecord $row) => $row->payload)->values()->all())
            ->all();
    }

    public function upsert(string $collection, array $payload): array
    {
        $id = (string) ($payload['id'] ?? throw new \InvalidArgumentException('Record id wajib diisi.'));
        $now = now()->toISOString();
        $payload['updatedAt'] = $now;

        AppRecord::updateOrCreate(
            ['collection' => $collection, 'record_id' => $id],
            ['payload' => $payload, 'deleted_at' => null],
        );

        return $payload;
    }

    public function delete(string $collection, string $id): void
    {
        AppRecord::query()->where('collection', $collection)->where('record_id', $id)->update([
            'deleted_at' => now(),
            'payload' => DB::raw("JSON_SET(payload, '$.deletedAt', '" . now()->toISOString() . "')"),
        ]);
    }
}
