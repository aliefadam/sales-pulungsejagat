<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use Database\Seeders\ProductSeeder;
use Database\Seeders\WarehouseStockSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class WarehouseStockSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_it_seeds_100_pack_for_each_product_without_resetting_existing_stock(): void
    {
        $this->seed(ProductSeeder::class);

        $existingProductId = 'PRD-PS-SGR-12';
        AppRecord::create([
            'collection' => 'app_warehouse_stock',
            'record_id' => 'WS-'.$existingProductId,
            'payload' => ['id' => 'WS-'.$existingProductId, 'productId' => $existingProductId, 'qtyPack' => 27],
        ]);

        $this->seed(WarehouseStockSeeder::class);

        $products = AppRecord::query()->where('collection', 'app_products')->get();
        $stocks = AppRecord::query()->where('collection', 'app_warehouse_stock')->get();

        $this->assertCount($products->count(), $stocks);
        $this->assertSame(100, $stocks->firstWhere('record_id', 'WS-PRD-PS-SGT-12')->payload['qtyPack']);
        $this->assertSame(27, $stocks->firstWhere('record_id', 'WS-'.$existingProductId)->payload['qtyPack']);

        $this->seed(WarehouseStockSeeder::class);

        $this->assertSame($products->count(), AppRecord::query()->where('collection', 'app_warehouse_stock')->count());
        $this->assertSame(27, AppRecord::query()->where('collection', 'app_warehouse_stock')
            ->where('record_id', 'WS-'.$existingProductId)->firstOrFail()->payload['qtyPack']);
    }
}
