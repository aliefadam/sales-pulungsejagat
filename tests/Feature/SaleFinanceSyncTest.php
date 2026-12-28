<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class SaleFinanceSyncTest extends TestCase
{
    use RefreshDatabase;

    private function prepareRecords(): User
    {
        $salesman = User::factory()->create(['username' => 'sales-sync', 'role' => 'salesman', 'active' => true]);
        AppRecord::create(['collection' => 'app_salesmen', 'record_id' => 'SLS-1', 'payload' => ['id' => 'SLS-1', 'username' => 'sales-sync', 'name' => 'Sales Sync', 'active' => true]]);
        AppRecord::create(['collection' => 'app_outlets', 'record_id' => 'OUT-1', 'payload' => ['id' => 'OUT-1', 'name' => 'Outlet Sync', 'salesmanId' => 'SLS-1', 'status' => 'Aktif']]);
        AppRecord::create(['collection' => 'app_products', 'record_id' => 'PRD-1', 'payload' => [
            'id' => 'PRD-1', 'brand' => 'PS.', 'variant' => 'SUGAR GRAPE', 'active' => true,
            'packPerSlop' => 10, 'pricePerSlop' => 110000, 'pricePerPack' => 11000,
        ]]);
        AppRecord::create(['collection' => 'app_salesman_stock', 'record_id' => 'SS-SLS-1-PRD-1', 'payload' => [
            'id' => 'SS-SLS-1-PRD-1', 'salesmanId' => 'SLS-1', 'productId' => 'PRD-1', 'qtyPack' => 15,
        ]]);

        return $salesman;
    }

    public function test_paid_sale_reduces_stock_and_is_counted_by_finance(): void
    {
        $this->actingAs($this->prepareRecords())
            ->postJson('/api/sales', [
                'outletId' => 'OUT-1',
                'items' => [
                    ['productId' => 'PRD-1', 'unit' => 'slop', 'qty' => 1],
                    ['productId' => 'PRD-1', 'unit' => 'pack', 'qty' => 1],
                ],
                'payments' => [['amount' => 121000, 'method' => 'Cash']],
                'notes' => '',
            ])
            ->assertCreated()
            ->assertJsonPath('data.total', 121000)
            ->assertJsonPath('data.paid', 121000)
            ->assertJsonPath('data.items.0.qtyPack', 10)
            ->assertJsonPath('data.items.1.qtyPack', 1);

        $this->assertSame(4, AppRecord::where('collection', 'app_salesman_stock')->first()->payload['qtyPack']);
        $this->assertSame(121000, AppRecord::where('collection', 'app_payments')->first()->payload['amount']);
        $this->assertMatchesRegularExpression('/^INV-\d{8}-0001$/', AppRecord::where('collection', 'app_sales')->first()->payload['no']);
        $this->assertMatchesRegularExpression('/^PAY-\d{8}-0001$/', AppRecord::where('collection', 'app_payments')->first()->payload['no']);
        $this->assertSame(-11, AppRecord::where('collection', 'app_stock_movements')->first()->payload['delta']);

        $finance = User::factory()->create(['username' => 'finance-sync', 'role' => 'finance', 'active' => true]);
        $this->actingAs($finance)
            ->postJson('/api/finance-handovers', [
                'salesmanId' => 'SLS-1', 'date' => now('Asia/Jakarta')->toDateString(),
                'amount' => 121000, 'method' => 'Tunai',
                'items' => [['productId' => 'PRD-1', 'qtyPack' => 4]],
            ])
            ->assertCreated()
            ->assertJsonPath('data.expected', 121000)
            ->assertJsonPath('data.returnedPack', 4);
    }

    public function test_sale_with_insufficient_stock_writes_nothing(): void
    {
        $this->actingAs($this->prepareRecords())
            ->postJson('/api/sales', [
                'outletId' => 'OUT-1',
                'items' => [['productId' => 'PRD-1', 'unit' => 'slop', 'qty' => 2]],
                'payments' => [['amount' => 220000, 'method' => 'Cash']],
            ])
            ->assertUnprocessable();

        $this->assertSame(15, AppRecord::where('collection', 'app_salesman_stock')->first()->payload['qtyPack']);
        $this->assertSame(0, AppRecord::where('collection', 'app_sales')->count());
        $this->assertSame(0, AppRecord::where('collection', 'app_payments')->count());
    }

    public function test_visit_and_sale_are_saved_together_and_linked(): void
    {
        Storage::fake('local');
        Storage::disk('local')->put('visit-photos/PHOTO1.jpg', 'photo');
        Storage::disk('local')->put('visit-photos/PHOTO1B.jpg', 'photo');
        $response = $this->actingAs($this->prepareRecords())
            ->postJson('/api/sales', [
                'outletId' => 'OUT-1',
                'items' => [['productId' => 'PRD-1', 'unit' => 'pack', 'qty' => 2]],
                'payments' => [['amount' => 11000, 'method' => 'Cash']],
                'visit' => ['note' => 'Kunjungan pagi', 'lat' => -7.2517, 'lng' => 112.6482, 'photoIds' => ['PHOTO1', 'PHOTO1B']],
            ])
            ->assertCreated();

        $sale = $response->json('data');
        $visit = AppRecord::where('collection', 'app_visits')->firstOrFail()->payload;
        $this->assertSame($visit['id'], $sale['visitId']);
        $this->assertSame($sale['id'], $visit['saleId']);
        $this->assertSame('Berhasil Menjual', $visit['result']);
        $this->assertSame(['PHOTO1', 'PHOTO1B'], $visit['photoIds']);
        $this->assertSame(-7.2517, $visit['lat']);
        $this->assertSame(13, AppRecord::where('collection', 'app_salesman_stock')->first()->payload['qtyPack']);
    }

    public function test_failed_sale_does_not_leave_a_visit(): void
    {
        Storage::fake('local');
        Storage::disk('local')->put('visit-photos/PHOTO2.jpg', 'photo');
        $this->actingAs($this->prepareRecords())
            ->postJson('/api/sales', [
                'outletId' => 'OUT-1',
                'items' => [['productId' => 'PRD-1', 'unit' => 'slop', 'qty' => 2]],
                'payments' => [],
                'visit' => ['note' => '', 'lat' => -7.2517, 'lng' => 112.6482, 'photoIds' => ['PHOTO2']],
            ])
            ->assertUnprocessable();

        $this->assertSame(0, AppRecord::where('collection', 'app_visits')->count());
        $this->assertSame(0, AppRecord::where('collection', 'app_sales')->count());
        $this->assertSame(15, AppRecord::where('collection', 'app_salesman_stock')->first()->payload['qtyPack']);
    }

    public function test_visit_photo_is_uploaded_and_visible_with_saved_visit(): void
    {
        Storage::fake('local');
        $salesman = $this->prepareRecords();
        $photoId = $this->actingAs($salesman)
            ->post('/api/visit-photos', ['photo' => UploadedFile::fake()->image('kunjungan.jpg', 400, 300)], ['Accept' => 'application/json'])
            ->assertCreated()
            ->json('data.id');

        $this->assertNotEmpty($photoId);
        Storage::disk('local')->assertExists('visit-photos/'.$photoId.'.jpg');
        $secondPhotoId = $this->post('/api/visit-photos', ['photo' => UploadedFile::fake()->image('kedua.jpg', 400, 300)], ['Accept' => 'application/json'])
            ->assertCreated()->json('data.id');

        $this->postJson('/api/sales', [
            'outletId' => 'OUT-1',
            'items' => [['productId' => 'PRD-1', 'unit' => 'pack', 'qty' => 1]],
            'payments' => [],
            'visit' => ['note' => '', 'lat' => -7.2517, 'lng' => 112.6482, 'photoIds' => [$photoId, $secondPhotoId]],
        ])->assertCreated();

        $this->assertSame([$photoId, $secondPhotoId], AppRecord::where('collection', 'app_visits')->first()->payload['photoIds']);
        $this->get('/api/visit-photos/'.$photoId)->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->get('/api/visit-photos/'.$secondPhotoId)->assertOk();

        $otherSalesman = User::factory()->create(['username' => 'other-sales', 'role' => 'salesman', 'active' => true]);
        $this->actingAs($otherSalesman)->get('/api/visit-photos/'.$photoId)->assertForbidden();
    }

    public function test_visit_without_sale_can_keep_its_photo(): void
    {
        Storage::fake('local');
        $this->actingAs($this->prepareRecords());
        $photoId = $this->post('/api/visit-photos', ['photo' => UploadedFile::fake()->image('outlet.jpg')], ['Accept' => 'application/json'])
            ->assertCreated()->json('data.id');
        $secondPhotoId = $this->post('/api/visit-photos', ['photo' => UploadedFile::fake()->image('outlet-2.jpg')], ['Accept' => 'application/json'])
            ->assertCreated()->json('data.id');
        $thirdPhotoId = $this->post('/api/visit-photos', ['photo' => UploadedFile::fake()->image('outlet-3.jpg')], ['Accept' => 'application/json'])
            ->assertCreated()->json('data.id');

        $this->postJson('/api/visits', [
            'outletId' => 'OUT-1', 'result' => 'Toko Tutup',
            'note' => 'Toko tutup sore hari', 'photoIds' => [$photoId, $secondPhotoId, $thirdPhotoId],
        ])->assertCreated();

        $this->assertSame([$photoId, $secondPhotoId, $thirdPhotoId], AppRecord::where('collection', 'app_visits')->first()->payload['photoIds']);
        $this->get('/api/visit-photos/'.$photoId)->assertOk();
        $this->get('/api/visit-photos/'.$secondPhotoId)->assertOk();
        $this->get('/api/visit-photos/'.$thirdPhotoId)->assertOk();
    }

    public function test_visit_photo_is_required_for_both_visit_flows(): void
    {
        $this->actingAs($this->prepareRecords());
        $this->postJson('/api/visits', [
            'outletId' => 'OUT-1', 'result' => 'Toko Tutup', 'note' => 'Toko tutup sore hari',
        ])->assertUnprocessable()->assertJsonValidationErrors('photoIds');

        $this->postJson('/api/sales', [
            'outletId' => 'OUT-1',
            'items' => [['productId' => 'PRD-1', 'unit' => 'pack', 'qty' => 1]],
            'payments' => [],
            'visit' => ['note' => 'Kunjungan pagi'],
        ])->assertUnprocessable()->assertJsonValidationErrors('visit.photoIds');

        $this->assertSame(0, AppRecord::where('collection', 'app_visits')->count());
        $this->assertSame(0, AppRecord::where('collection', 'app_sales')->count());
    }

    public function test_visit_rejects_more_than_three_photos(): void
    {
        $this->actingAs($this->prepareRecords());
        $ids = ['P1', 'P2', 'P3', 'P4'];

        $this->postJson('/api/visits', [
            'outletId' => 'OUT-1', 'result' => 'Toko Tutup',
            'note' => 'Toko tutup sore hari', 'photoIds' => $ids,
        ])->assertUnprocessable()->assertJsonValidationErrors('photoIds');

        $this->postJson('/api/sales', [
            'outletId' => 'OUT-1',
            'items' => [['productId' => 'PRD-1', 'unit' => 'pack', 'qty' => 1]],
            'payments' => [], 'visit' => ['photoIds' => $ids],
        ])->assertUnprocessable()->assertJsonValidationErrors('visit.photoIds');

        $this->assertSame(0, AppRecord::where('collection', 'app_visits')->count());
    }

    public function test_finance_cannot_create_a_salesman_sale(): void
    {
        $this->prepareRecords();
        $finance = User::factory()->create(['username' => 'finance-no-sale', 'role' => 'finance', 'active' => true]);

        $this->actingAs($finance)
            ->postJson('/api/sales', [
                'outletId' => 'OUT-1',
                'items' => [['productId' => 'PRD-1', 'unit' => 'pack', 'qty' => 1]],
                'payments' => [],
            ])
            ->assertForbidden();

        $this->assertSame(0, AppRecord::where('collection', 'app_sales')->count());
    }
}
