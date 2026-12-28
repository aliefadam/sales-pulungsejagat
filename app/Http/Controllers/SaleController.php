<?php

namespace App\Http\Controllers;

use App\Models\AppRecord;
use App\Support\DocumentNumber;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class SaleController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        abort_unless($request->user()?->role === 'salesman', 403);
        $input = $request->validate([
            'outletId' => ['required', 'string'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.productId' => ['required', 'string'],
            'items.*.unit' => ['required', 'in:pack,slop'],
            'items.*.qty' => ['required', 'integer', 'min:1'],
            'payments' => ['present', 'array'],
            'payments.*.amount' => ['required', 'integer', 'min:1'],
            'payments.*.method' => ['required', 'in:Cash,Bank Transfer'],
            'payments.*.note' => ['nullable', 'string', 'max:1000'],
            'payments.*.proof' => ['nullable', 'array'],
            'notes' => ['nullable', 'string', 'max:2000'],
            'visitId' => ['nullable', 'string'],
            'visit' => ['nullable', 'array'],
            'visit.note' => ['nullable', 'string', 'max:2000'],
            'visit.lat' => ['nullable', 'numeric', 'between:-90,90'],
            'visit.lng' => ['nullable', 'numeric', 'between:-180,180'],
            'visit.photoIds' => ['required_with:visit', 'array', 'min:1', 'max:3'],
            'visit.photoIds.*' => ['required', 'string', 'regex:/^[A-Za-z0-9]+$/', 'distinct'],
        ]);

        $sale = DB::transaction(function () use ($request, $input): array {
            $actor = $request->user();
            $salesman = AppRecord::query()->where('collection', 'app_salesmen')->get()
                ->pluck('payload')->first(fn ($row) => ($row['username'] ?? null) === $actor->username && ($row['active'] ?? false));
            if (! $salesman) {
                throw ValidationException::withMessages(['salesman' => 'Akun tidak terhubung dengan salesman aktif.']);
            }
            $salesmanId = $salesman['id'];
            $outlet = AppRecord::query()->where('collection', 'app_outlets')->where('record_id', $input['outletId'])->first()?->payload;
            if (! $outlet || ($outlet['salesmanId'] ?? null) !== $salesmanId || ($outlet['status'] ?? null) === 'Diarsipkan') {
                throw ValidationException::withMessages(['outletId' => 'Outlet tidak tersedia untuk salesman ini.']);
            }
            if (isset($input['visit']) && ! empty($input['visitId'])) {
                throw ValidationException::withMessages(['visit' => 'Pilih salah satu cara menghubungkan kunjungan.']);
            }
            foreach ($input['visit']['photoIds'] ?? [] as $photoId) {
                $exists = collect(['jpg', 'png', 'webp'])->contains(fn ($ext) => Storage::disk('local')->exists('visit-photos/'.$photoId.'.'.$ext));
                if (! $exists) throw ValidationException::withMessages(['visit.photoIds' => 'Salah satu foto kunjungan tidak ditemukan.']);
            }

            $lines = [];
            $quantityByProduct = [];
            foreach ($input['items'] as $item) {
                $product = AppRecord::query()->where('collection', 'app_products')->where('record_id', $item['productId'])->first()?->payload;
                if (! $product || ! ($product['active'] ?? false)) {
                    throw ValidationException::withMessages(['items' => 'Produk tidak aktif atau tidak ditemukan.']);
                }
                $price = (int) $product[$item['unit'] === 'slop' ? 'pricePerSlop' : 'pricePerPack'];
                $packs = $item['qty'] * ($item['unit'] === 'slop' ? (int) $product['packPerSlop'] : 1);
                $quantityByProduct[$item['productId']] = ($quantityByProduct[$item['productId']] ?? 0) + $packs;
                $lines[] = [
                    'productId' => $item['productId'], 'unit' => $item['unit'], 'qty' => $item['qty'],
                    'qtyPack' => $packs, 'price' => $price, 'subtotal' => $price * $item['qty'],
                ];
            }

            $stocks = [];
            ksort($quantityByProduct);
            foreach ($quantityByProduct as $productId => $packs) {
                $stock = AppRecord::query()->where('collection', 'app_salesman_stock')
                    ->where('record_id', 'SS-'.$salesmanId.'-'.$productId)->lockForUpdate()->first();
                $available = (int) ($stock?->payload['qtyPack'] ?? 0);
                $pending = AppRecord::query()->where('collection', 'app_stock_returns')->get()->pluck('payload')
                    ->filter(fn ($row) => ($row['salesmanId'] ?? null) === $salesmanId && ($row['status'] ?? null) === 'Submitted')
                    ->sum(fn ($row) => collect($row['items'] ?? [])->where('productId', $productId)->sum('qtyPack'));
                if ($packs > $available - $pending) {
                    throw ValidationException::withMessages(['items' => "Stok {$productId} tidak mencukupi. Tersedia ".max(0, $available - $pending).' pack.']);
                }
                $stocks[$productId] = [$stock, $available];
            }

            $total = array_sum(array_column($lines, 'subtotal'));
            $paid = array_sum(array_column($input['payments'], 'amount'));
            if ($paid > $total) {
                throw ValidationException::withMessages(['payments' => 'Pembayaran melebihi total transaksi.']);
            }
            foreach ($input['payments'] as $payment) {
                if ($payment['method'] === 'Bank Transfer' && empty($payment['proof'])) {
                    throw ValidationException::withMessages(['payments' => 'Bukti transfer wajib dilampirkan.']);
                }
            }

            $date = now('Asia/Jakarta')->toDateString();
            $now = now()->toISOString();
            $id = 'SAL-'.Str::upper(Str::ulid());
            $number = DocumentNumber::next('INV', $date);
            $balance = $total - $paid;
            $status = $balance === 0 ? 'Lunas' : ($paid > 0 ? 'Dibayar Sebagian' : 'Belum Lunas');
            $visitId = $input['visitId'] ?? null;
            if (isset($input['visit'])) {
                $visitId = 'VST-'.Str::upper(Str::ulid());
                AppRecord::create(['collection' => 'app_visits', 'record_id' => $visitId, 'payload' => [
                    'id' => $visitId, 'createdAt' => $now, 'outletId' => $input['outletId'],
                    'salesmanId' => $salesmanId, 'date' => $date, 'ts' => $now,
                    'lat' => $input['visit']['lat'] ?? $outlet['lat'],
                    'lng' => $input['visit']['lng'] ?? $outlet['lng'],
                    'result' => 'Berhasil Menjual', 'note' => trim($input['visit']['note'] ?? ''),
                    'saleId' => $id, 'photoId' => $input['visit']['photoIds'][0], 'photoIds' => $input['visit']['photoIds'],
                ]]);
            }
            $payload = [
                'id' => $id, 'createdAt' => $now, 'no' => $number, 'date' => $date, 'ts' => $now,
                'salesmanId' => $salesmanId, 'outletId' => $input['outletId'], 'items' => $lines,
                'total' => $total, 'paid' => $paid, 'balance' => $balance, 'status' => $status,
                'notes' => trim($input['notes'] ?? ''), 'visitId' => $visitId,
                'createdBy' => (string) $actor->id, 'voidedAt' => null,
            ];
            AppRecord::create(['collection' => 'app_sales', 'record_id' => $id, 'payload' => $payload]);

            foreach ($input['payments'] as $payment) {
                $paymentId = 'PAY-'.Str::upper(Str::ulid());
                AppRecord::create(['collection' => 'app_payments', 'record_id' => $paymentId, 'payload' => [
                    'id' => $paymentId, 'createdAt' => $now,
                    'no' => DocumentNumber::next('PAY', $date),
                    'date' => $date, 'ts' => $now, 'kind' => 'PENJUALAN', 'saleId' => $id,
                    'saleNo' => $number, 'outletId' => $input['outletId'], 'salesmanId' => $salesmanId,
                    'amount' => $payment['amount'], 'method' => $payment['method'],
                    'note' => trim($payment['note'] ?? '') ?: 'Pembayaran saat transaksi',
                    'proof' => $payment['method'] === 'Bank Transfer' ? ($payment['proof'] ?? null) : null,
                    'userId' => (string) $actor->id, 'userName' => $actor->name,
                ]]);
            }

            $receivableId = 'RCV-'.Str::upper(Str::ulid());
            AppRecord::create(['collection' => 'app_receivables', 'record_id' => $receivableId, 'payload' => [
                'id' => $receivableId, 'createdAt' => $now, 'saleId' => $id, 'saleNo' => $number,
                'outletId' => $input['outletId'], 'salesmanId' => $salesmanId, 'date' => $date,
                'totalBill' => $total, 'totalPaid' => $paid, 'remaining' => $balance,
                'status' => $balance === 0 ? 'Lunas' : ($paid > 0 ? 'Sebagian' : 'Belum Dibayar'),
            ]]);

            foreach ($stocks as $productId => [$stock, $before]) {
                $after = $before - $quantityByProduct[$productId];
                $stockPayload = $stock->payload;
                $stockPayload['qtyPack'] = $after;
                $stockPayload['updatedAt'] = $now;
                $stock->update(['payload' => $stockPayload]);
                $movementId = 'MV-'.Str::upper(Str::ulid());
                AppRecord::create(['collection' => 'app_stock_movements', 'record_id' => $movementId, 'payload' => [
                    'id' => $movementId, 'createdAt' => $now, 'ts' => $now, 'date' => $date,
                    'type' => 'SALE_DEDUCTION', 'productId' => $productId, 'location' => 'SALESMAN',
                    'salesmanId' => $salesmanId, 'delta' => -$quantityByProduct[$productId],
                    'balanceAfter' => $after, 'refNo' => $number, 'userId' => (string) $actor->id,
                    'userName' => $actor->name, 'note' => "Penjualan ke {$outlet['name']}",
                ]]);
            }

            if (! empty($input['visitId'])) {
                $visit = AppRecord::query()->where('collection', 'app_visits')->where('record_id', $input['visitId'])->first();
                if (! $visit || ($visit->payload['salesmanId'] ?? null) !== $salesmanId || ($visit->payload['outletId'] ?? null) !== $input['outletId'] || ! empty($visit->payload['saleId'])) {
                    throw ValidationException::withMessages(['visitId' => 'Kunjungan outlet tidak valid.']);
                }
                $visitPayload = $visit->payload;
                $visitPayload['saleId'] = $id;
                $visit->update(['payload' => $visitPayload]);
            }

            return $payload;
        });

        return response()->json(['data' => $sale], 201);
    }
}
