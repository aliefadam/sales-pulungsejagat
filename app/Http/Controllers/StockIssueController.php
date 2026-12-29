<?php

namespace App\Http\Controllers;

use App\Models\AppRecord;
use App\Support\DocumentNumber;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class StockIssueController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        abort_unless(in_array($request->user()?->role, ['superadmin', 'admin', 'finance'], true), 403);
        $input = $request->validate([
            'salesmanId' => ['required', 'string'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.productId' => ['required', 'string'],
            'items.*.requestedPack' => ['required', 'integer', 'min:1'],
        ]);
        $items = collect($input['items']);
        if ($items->pluck('productId')->unique()->count() !== $items->count()) {
            throw ValidationException::withMessages(['items' => 'Produk tidak boleh ganda.']);
        }

        $record = DB::transaction(function () use ($input, $items, $request) {
            $salesman = AppRecord::query()->where('collection', 'app_salesmen')->where('record_id', $input['salesmanId'])->first()?->payload;
            if (! $salesman || ! ($salesman['active'] ?? false)) {
                throw ValidationException::withMessages(['salesmanId' => 'Salesman aktif tidak ditemukan.']);
            }

            $prepared = [];
            foreach ($items as $item) {
                $product = AppRecord::query()->where('collection', 'app_products')->where('record_id', $item['productId'])->lockForUpdate()->first()?->payload;
                if (! $product || ! ($product['active'] ?? false)) {
                    throw ValidationException::withMessages(['items' => 'Produk tidak aktif atau tidak ditemukan.']);
                }
                $warehouse = AppRecord::withTrashed()->where('collection', 'app_warehouse_stock')->where('record_id', 'WS-'.$item['productId'])->lockForUpdate()->first();
                $available = (int) ($warehouse?->payload['qtyPack'] ?? 0);
                $prepared[] = [$item, $warehouse, $available];
            }

            $now = now()->toISOString();
            $date = now('Asia/Jakarta')->toDateString();
            $id = 'ISS-'.Str::upper(Str::ulid());
            $number = DocumentNumber::next('ISS', $date);
            $actor = $request->user();
            $payload = [
                'id' => $id, 'createdAt' => $now, 'no' => $number, 'date' => $date,
                'salesmanId' => $input['salesmanId'], 'status' => 'Issued',
                'items' => $items->map(fn ($item) => ['productId' => $item['productId'], 'requestedPack' => $item['requestedPack'], 'issuedPack' => $item['requestedPack']])->all(),
                'notes' => trim($input['notes'] ?? ''), 'submittedAt' => $now,
                'processedBy' => (string) $actor->id, 'processedByName' => $actor->name,
                'processedAt' => $now, 'readyAt' => $now, 'issuedAt' => $now,
                'deliveredByName' => $actor->name, 'receivedByName' => $salesman['name'], 'rejectReason' => '',
            ];
            AppRecord::create(['collection' => 'app_stock_requests', 'record_id' => $id, 'payload' => $payload]);

            foreach ($prepared as [$item, $warehouse, $available]) {
                $productId = $item['productId'];
                $quantity = $item['requestedPack'];
                $warehouseId = 'WS-'.$productId;
                $warehousePayload = $warehouse?->payload ?? ['id' => $warehouseId, 'createdAt' => $now, 'productId' => $productId];
                $warehousePayload['qtyPack'] = $available - $quantity;
                $warehousePayload['updatedAt'] = $now;
                if ($warehouse) {
                    $warehouse->payload = $warehousePayload;
                    $warehouse->deleted_at = null;
                    $warehouse->save();
                } else {
                    AppRecord::create(['collection' => 'app_warehouse_stock', 'record_id' => $warehouseId, 'payload' => $warehousePayload]);
                }

                $salesmanStockId = 'SS-'.$input['salesmanId'].'-'.$productId;
                $salesmanStock = AppRecord::query()->where('collection', 'app_salesman_stock')->where('record_id', $salesmanStockId)->lockForUpdate()->first();
                $salesmanPayload = $salesmanStock?->payload ?? ['id' => $salesmanStockId, 'createdAt' => $now, 'salesmanId' => $input['salesmanId'], 'productId' => $productId];
                $salesmanPayload['qtyPack'] = (int) ($salesmanPayload['qtyPack'] ?? 0) + $quantity;
                $salesmanPayload['updatedAt'] = $now;
                AppRecord::updateOrCreate(['collection' => 'app_salesman_stock', 'record_id' => $salesmanStockId], ['payload' => $salesmanPayload]);

                foreach ([['WAREHOUSE', -$quantity, $available - $quantity], ['SALESMAN', $quantity, $salesmanPayload['qtyPack']]] as [$location, $delta, $balance]) {
                    $movementId = 'MV-'.Str::upper(Str::ulid());
                    AppRecord::create(['collection' => 'app_stock_movements', 'record_id' => $movementId, 'payload' => [
                        'id' => $movementId, 'createdAt' => $now, 'ts' => $now, 'date' => now()->toDateString(),
                        'type' => 'STOCK_ISSUE', 'productId' => $productId, 'location' => $location,
                        'salesmanId' => $location === 'SALESMAN' ? $input['salesmanId'] : null,
                        'delta' => $delta, 'balanceAfter' => $balance, 'refNo' => $number,
                        'userId' => (string) $actor->id, 'userName' => $actor->name,
                        'note' => "Barang diserahkan langsung oleh Finance ({$number})",
                    ]]);
                }
            }

            return $payload;
        });

        return response()->json(['data' => $record], 201);
    }
}
