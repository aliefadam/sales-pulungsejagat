<?php

namespace App\Http\Controllers;

use App\Models\AppRecord;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class SalesClosingController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        abort_unless($request->user()?->role === 'salesman', 403);
        $input = $request->validate(['salesmanId' => ['required', 'string'], 'date' => ['required', 'date_format:Y-m-d']]);
        $salesman = AppRecord::query()->where('collection', 'app_salesmen')->where('record_id', $input['salesmanId'])->first()?->payload;
        abort_unless($salesman && ($salesman['username'] ?? null) === $request->user()->username, 403);

        $record = DB::transaction(function () use ($input) {
            $salesmanId = $input['salesmanId'];
            $date = $input['date'];
            $handover = AppRecord::query()->where('collection', 'app_finance_handovers')
                ->where('record_id', 'FHO-'.$date.'-'.$salesmanId)->first();
            if (! $handover) {
                throw ValidationException::withMessages(['date' => 'Finance belum mencatat setoran dan sisa barang untuk tanggal ini.']);
            }
            $deposit = AppRecord::query()->where('collection', 'app_deposits')->where('record_id', $handover->payload['depositId'])->first();
            if (($deposit?->payload['status'] ?? null) !== 'Approved') {
                throw ValidationException::withMessages(['date' => 'Setoran Finance belum selesai dicatat.']);
            }
            $remaining = AppRecord::query()->where('collection', 'app_salesman_stock')->get()
                ->pluck('payload')->filter(fn ($p) => ($p['salesmanId'] ?? null) === $salesmanId)
                ->sum(fn ($p) => (int) ($p['qtyPack'] ?? 0));
            if ($remaining > 0) {
                throw ValidationException::withMessages(['date' => "Masih ada {$remaining} pack stok yang belum dikembalikan."]);
            }
            $active = AppRecord::query()->where('collection', 'app_work_sessions')->get()
                ->pluck('payload')->contains(fn ($p) => ($p['salesmanId'] ?? null) === $salesmanId && ($p['status'] ?? null) === 'Aktif');
            if ($active) {
                throw ValidationException::withMessages(['date' => 'Aktivitas kerja masih berjalan.']);
            }
            $pendingReturn = AppRecord::query()->where('collection', 'app_stock_returns')->get()
                ->pluck('payload')->contains(fn ($p) => ($p['salesmanId'] ?? null) === $salesmanId && ($p['status'] ?? null) === 'Submitted');
            if ($pendingReturn) {
                throw ValidationException::withMessages(['date' => 'Masih ada pengembalian lama yang menunggu verifikasi.']);
            }

            $id = 'CLS-'.$date.'-'.$salesmanId;
            if (AppRecord::query()->where('collection', 'app_daily_closings')->where('record_id', $id)->exists()) {
                throw ValidationException::withMessages(['date' => 'Anda sudah melakukan closing hari ini.']);
            }
            $now = now()->toISOString();
            $payload = [
                'id' => $id, 'createdAt' => $now, 'salesmanId' => $salesmanId,
                'date' => $date, 'closedAt' => $now,
                'status' => (int) ($deposit->payload['diff'] ?? 0) === 0 ? 'Selesai' : 'Terdapat Selisih',
            ];
            AppRecord::create(['collection' => 'app_daily_closings', 'record_id' => $id, 'payload' => $payload]);

            return $payload;
        });

        return response()->json(['data' => $record], 201);
    }
}
