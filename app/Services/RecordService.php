<?php

namespace App\Services;

use App\Models\AppRecord;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class RecordService
{
    public function salesmanId(User $user): ?string
    {
        return AppRecord::query()->where('collection', 'app_salesmen')->get()
            ->pluck('payload')->first(fn ($row) => ($row['username'] ?? null) === $user->username)['id'] ?? null;
    }

    public function all(?string $collection = null, ?User $user = null): array
    {
        $salesmanId = $user?->role === 'salesman' ? $this->salesmanId($user) : null;
        $privateCollections = [
            'app_outlets', 'app_salesman_stock', 'app_stock_requests', 'app_stock_returns',
            'app_sales', 'app_payments', 'app_receivables', 'app_deposits', 'app_visits',
            'app_gps_tracking', 'app_work_sessions', 'app_targets', 'app_daily_closings',
            'app_finance_handovers', 'app_stock_movements',
        ];

        return AppRecord::query()
            ->whereNull('deleted_at')
            ->when($collection, fn ($query) => $query->where('collection', $collection))
            ->get()
            ->filter(function (AppRecord $row) use ($user, $salesmanId, $privateCollections) {
                if ($row->collection === 'app_audit_logs' && ($row->payload['role'] ?? null) === 'superadmin') return false;
                if ($user?->role !== 'salesman') return true;
                if ($row->collection === 'app_users') return ($row->payload['username'] ?? null) === $user->username;
                if ($row->collection === 'app_salesmen') return ($row->payload['id'] ?? null) === $salesmanId;
                if (in_array($row->collection, $privateCollections, true)) {
                    return $salesmanId !== null && ($row->payload['salesmanId'] ?? null) === $salesmanId;
                }
                return true;
            })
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
