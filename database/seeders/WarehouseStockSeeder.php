<?php

namespace Database\Seeders;

use App\Models\AppRecord;
use Illuminate\Database\Seeder;

class WarehouseStockSeeder extends Seeder
{
    public function run(): void
    {
        $now = now()->toISOString();

        AppRecord::query()->where('collection', 'app_products')->get()->each(function (AppRecord $product) use ($now): void {
            $stockId = 'WS-'.$product->record_id;
            $stock = AppRecord::withTrashed()->firstOrNew([
                'collection' => 'app_warehouse_stock',
                'record_id' => $stockId,
            ]);

            if ($stock->exists && ! $stock->trashed()) {
                return;
            }

            $stock->payload = [
                'id' => $stockId,
                'createdAt' => $stock->payload['createdAt'] ?? $now,
                'productId' => $product->record_id,
                'qtyPack' => 1000,
                'updatedAt' => $now,
            ];
            $stock->deleted_at = null;
            $stock->save();
        });
    }
}
