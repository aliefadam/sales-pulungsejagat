<?php

namespace App\Http\Controllers;

use App\Models\AppRecord;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class FinanceHandoverController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        abort_unless(in_array($request->user()?->role, ['superadmin', 'admin', 'finance'], true), 403);
        $input = $request->validate([
            'salesmanId' => ['required', 'string'],
            'date' => ['required', 'date_format:Y-m-d'],
            'amount' => ['required', 'integer', 'min:0'],
            'method' => ['required', 'in:Tunai,Transfer'],
            'note' => ['nullable', 'string', 'max:2000'],
            'items' => ['present', 'array'],
            'items.*.productId' => ['required', 'string'],
            'items.*.qtyPack' => ['required', 'integer', 'min:1'],
        ]);
        if ($input['date'] > now('Asia/Jakarta')->toDateString()) {
            throw ValidationException::withMessages(['date' => 'Tanggal kerja tidak boleh di masa depan.']);
        }
        $items = collect($input['items']);
        if ($items->pluck('productId')->unique()->count() !== $items->count()) {
            throw ValidationException::withMessages(['items' => 'Produk pengembalian tidak boleh ganda.']);
        }

        $handover = DB::transaction(function () use ($input, $items, $request) {
            $salesman = AppRecord::query()->where('collection', 'app_salesmen')->where('record_id', $input['salesmanId'])->first()?->payload;
            if (! $salesman || ! ($salesman['active'] ?? false)) {
                throw ValidationException::withMessages(['salesmanId' => 'Salesman aktif tidak ditemukan.']);
            }
            $handoverId = 'FHO-'.$input['date'].'-'.$input['salesmanId'];
            if (AppRecord::query()->where('collection', 'app_finance_handovers')->where('record_id', $handoverId)->exists()) {
                throw ValidationException::withMessages(['date' => 'Serah terima salesman pada tanggal ini sudah dicatat Finance.']);
            }
            $pendingReturn = AppRecord::query()->where('collection', 'app_stock_returns')->get()
                ->pluck('payload')->contains(fn ($p) => ($p['salesmanId'] ?? null) === $input['salesmanId'] && ($p['status'] ?? null) === 'Submitted');
            if ($pendingReturn) {
                throw ValidationException::withMessages(['items' => 'Masih ada pengembalian lama yang menunggu verifikasi. Selesaikan terlebih dahulu agar stok tidak tercatat dua kali.']);
            }

            $prepared = [];
            foreach ($items as $item) {
                $stock = AppRecord::query()->where('collection', 'app_salesman_stock')
                    ->where('record_id', 'SS-'.$input['salesmanId'].'-'.$item['productId'])->lockForUpdate()->first();
                $available = (int) ($stock?->payload['qtyPack'] ?? 0);
                if ($available < $item['qtyPack']) {
                    throw ValidationException::withMessages(['items' => "Stok salesman untuk {$item['productId']} hanya {$available} pack."]);
                }
                $prepared[] = [$item, $stock, $available];
            }

            $now = now()->toISOString();
            $actor = $request->user();
            $payments = AppRecord::query()->where('collection', 'app_payments')->get()->pluck('payload')
                ->filter(fn ($p) => ($p['salesmanId'] ?? null) === $input['salesmanId'] && ($p['date'] ?? null) === $input['date']);
            $expected = $payments->sum(fn ($p) => (int) ($p['amount'] ?? 0));
            $depositId = 'DEP-'.Str::upper(Str::ulid());
            $depositNo = 'STR-'.str_replace('-', '', $input['date']).'-'.Str::upper(Str::random(6));
            AppRecord::create(['collection' => 'app_deposits', 'record_id' => $depositId, 'payload' => [
                'id' => $depositId, 'createdAt' => $now, 'no' => $depositNo, 'date' => $input['date'],
                'salesmanId' => $input['salesmanId'], 'amount' => $input['amount'], 'expected' => $expected,
                'diff' => $expected - $input['amount'], 'method' => $input['method'], 'proof' => null,
                'status' => 'Approved', 'note' => trim($input['note'] ?? ''), 'submittedAt' => $now,
                'verifiedBy' => (string) $actor->id, 'verifiedByName' => $actor->name,
                'verifiedAt' => $now, 'financeNote' => 'Dicatat langsung saat serah terima sore oleh Finance.',
            ]]);

            $returnId = null;
            if ($prepared) {
                $returnId = 'RTN-'.Str::upper(Str::ulid());
                $returnNo = 'RTN-'.str_replace('-', '', $input['date']).'-'.Str::upper(Str::random(6));
                AppRecord::create(['collection' => 'app_stock_returns', 'record_id' => $returnId, 'payload' => [
                    'id' => $returnId, 'createdAt' => $now, 'no' => $returnNo, 'date' => $input['date'],
                    'salesmanId' => $input['salesmanId'], 'status' => 'Confirmed',
                    'items' => $items->map(fn ($item) => ['productId' => $item['productId'], 'qtyPack' => $item['qtyPack'], 'receivedPack' => $item['qtyPack']])->all(),
                    'note' => trim($input['note'] ?? ''), 'submittedAt' => $now, 'confirmedAt' => $now,
                    'confirmedBy' => (string) $actor->id, 'confirmedByName' => $actor->name, 'rejectReason' => '',
                ]]);
            }

            foreach ($prepared as [$item, $stock, $available]) {
                $productId = $item['productId'];
                $quantity = $item['qtyPack'];
                $salesPayload = $stock->payload;
                $salesPayload['qtyPack'] = $available - $quantity;
                $salesPayload['updatedAt'] = $now;
                $stock->update(['payload' => $salesPayload]);

                $warehouseId = 'WS-'.$productId;
                $warehouse = AppRecord::query()->where('collection', 'app_warehouse_stock')->where('record_id', $warehouseId)->lockForUpdate()->first();
                $warehousePayload = $warehouse?->payload ?? ['id' => $warehouseId, 'createdAt' => $now, 'productId' => $productId];
                $warehousePayload['qtyPack'] = (int) ($warehousePayload['qtyPack'] ?? 0) + $quantity;
                $warehousePayload['updatedAt'] = $now;
                AppRecord::updateOrCreate(['collection' => 'app_warehouse_stock', 'record_id' => $warehouseId], ['payload' => $warehousePayload]);

                foreach ([['SALESMAN', -$quantity, $available - $quantity], ['WAREHOUSE', $quantity, $warehousePayload['qtyPack']]] as [$location, $delta, $balance]) {
                    $movementId = 'MV-'.Str::upper(Str::ulid());
                    AppRecord::create(['collection' => 'app_stock_movements', 'record_id' => $movementId, 'payload' => [
                        'id' => $movementId, 'createdAt' => $now, 'ts' => $now, 'date' => $input['date'],
                        'type' => 'STOCK_RETURN', 'productId' => $productId, 'location' => $location,
                        'salesmanId' => $location === 'SALESMAN' ? $input['salesmanId'] : null,
                        'delta' => $delta, 'balanceAfter' => $balance, 'refNo' => $returnNo,
                        'userId' => (string) $actor->id, 'userName' => $actor->name,
                        'note' => "Pengembalian dicatat Finance ({$returnNo})",
                    ]]);
                }
            }

            $payload = [
                'id' => $handoverId, 'createdAt' => $now, 'date' => $input['date'],
                'salesmanId' => $input['salesmanId'], 'amount' => $input['amount'],
                'expected' => $expected, 'depositId' => $depositId, 'returnId' => $returnId,
                'returnedPack' => $items->sum('qtyPack'), 'recordedByName' => $actor->name,
                'note' => trim($input['note'] ?? ''),
            ];
            AppRecord::create(['collection' => 'app_finance_handovers', 'record_id' => $handoverId, 'payload' => $payload]);

            return $payload;
        });

        return response()->json(['data' => $handover], 201);
    }
}
