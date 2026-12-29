<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use Database\Seeders\ProductSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_product_seed_creates_all_pack_sizes_without_overwriting_existing_prices(): void
    {
        $this->seed(ProductSeeder::class);

        $products = AppRecord::query()->where('collection', 'app_products')->get()->pluck('payload');
        $this->assertCount(28, $products);
        $this->assertCount(28, $products->pluck('sku')->unique());
        $this->assertSame(11000, $products->firstWhere('sku', 'PS-SGR-12')['pricePerPack']);
        $this->assertSame(12000, $products->firstWhere('sku', 'PS-NWP-16')['pricePerPack']);
        $this->assertSame(22000, $products->firstWhere('sku', 'PS-BFI-16')['pricePerPack']);
        $this->assertSame(28000, $products->firstWhere('sku', 'PS-BNE-20')['pricePerPack']);
        $this->assertSame(10, $products->firstWhere('sku', 'PS-BNE-20')['packPerSlop']);
        $this->assertSame(280000, $products->firstWhere('sku', 'PS-BNE-20')['pricePerSlop']);

        $grape = AppRecord::query()->where('collection', 'app_products')->where('record_id', 'PRD-PS-SGR-12')->firstOrFail();
        $payload = $grape->payload;
        $payload['pricePerPack'] = 12500;
        $grape->payload = $payload;
        $grape->save();

        $this->seed(ProductSeeder::class);
        $this->assertSame(28, AppRecord::query()->where('collection', 'app_products')->count());
        $this->assertSame(12500, $grape->fresh()->payload['pricePerPack']);
    }

    public function test_existing_product_with_same_name_and_size_is_not_duplicated(): void
    {
        AppRecord::create([
            'collection' => 'app_products', 'record_id' => 'PRD-OLD-GRAPE',
            'payload' => [
                'id' => 'PRD-OLD-GRAPE', 'sku' => 'GRAPE', 'brand' => 'PS. Sugar',
                'variant' => 'Grape', 'basePerPack' => 12, 'pricePerPack' => 13000,
            ],
        ]);

        $this->seed(ProductSeeder::class);

        $this->assertSame(28, AppRecord::query()->where('collection', 'app_products')->count());
        $this->assertSame(0, AppRecord::query()->where('collection', 'app_products')->where('record_id', 'PRD-PS-SGR-12')->count());
        $this->assertSame(13000, AppRecord::query()->where('record_id', 'PRD-OLD-GRAPE')->firstOrFail()->payload['pricePerPack']);
    }
}
