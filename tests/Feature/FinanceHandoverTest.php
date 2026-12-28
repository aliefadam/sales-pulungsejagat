<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FinanceHandoverTest extends TestCase
{
    use RefreshDatabase;

    private function prepareRecords(): User
    {
        $user = User::factory()->create(['username' => 'finance-test', 'role' => 'finance', 'active' => true]);
        AppRecord::create(['collection' => 'app_salesmen', 'record_id' => 'SLS-1', 'payload' => ['id' => 'SLS-1', 'name' => 'Sales Demo', 'active' => true]]);
        AppRecord::create(['collection' => 'app_salesman_stock', 'record_id' => 'SS-SLS-1-PRD-1', 'payload' => ['id' => 'SS-SLS-1-PRD-1', 'salesmanId' => 'SLS-1', 'productId' => 'PRD-1', 'qtyPack' => 8]]);
        AppRecord::create(['collection' => 'app_warehouse_stock', 'record_id' => 'WS-PRD-1', 'payload' => ['id' => 'WS-PRD-1', 'productId' => 'PRD-1', 'qtyPack' => 12]]);
        AppRecord::create(['collection' => 'app_payments', 'record_id' => 'PAY-1', 'payload' => ['id' => 'PAY-1', 'salesmanId' => 'SLS-1', 'date' => now()->toDateString(), 'amount' => 100000, 'kind' => 'PENJUALAN']]);

        return $user;
    }

    public function test_finance_records_cash_and_returned_stock_together(): void
    {
        $this->actingAs($this->prepareRecords())
            ->postJson('/api/finance-handovers', [
                'salesmanId' => 'SLS-1', 'date' => now()->toDateString(), 'amount' => 100000,
                'method' => 'Tunai', 'items' => [['productId' => 'PRD-1', 'qtyPack' => 8]],
            ])
            ->assertCreated()
            ->assertJsonPath('data.returnedPack', 8);

        $this->assertSame(0, AppRecord::where('collection', 'app_salesman_stock')->first()->payload['qtyPack']);
        $this->assertSame(20, AppRecord::where('collection', 'app_warehouse_stock')->first()->payload['qtyPack']);
        $this->assertSame('Approved', AppRecord::where('collection', 'app_deposits')->first()->payload['status']);
        $this->assertSame('Confirmed', AppRecord::where('collection', 'app_stock_returns')->first()->payload['status']);
        $this->assertMatchesRegularExpression('/^STR-\d{8}-0001$/', AppRecord::where('collection', 'app_deposits')->first()->payload['no']);
        $this->assertMatchesRegularExpression('/^RTN-\d{8}-0001$/', AppRecord::where('collection', 'app_stock_returns')->first()->payload['no']);
        $this->assertSame(2, AppRecord::where('collection', 'app_stock_movements')->count());
        $this->assertSame(1, AppRecord::where('collection', 'app_finance_handovers')->count());
    }

    public function test_finance_can_record_zero_return_when_no_goods_are_handed_back(): void
    {
        $this->actingAs($this->prepareRecords())
            ->postJson('/api/finance-handovers', [
                'salesmanId' => 'SLS-1', 'date' => now()->toDateString(), 'amount' => 100000,
                'method' => 'Tunai', 'items' => [],
            ])
            ->assertCreated()
            ->assertJsonPath('data.returnedPack', 0);

        $this->assertSame(0, AppRecord::where('collection', 'app_stock_returns')->count());
    }

    public function test_invalid_return_creates_no_deposit_or_handover(): void
    {
        $this->actingAs($this->prepareRecords())
            ->postJson('/api/finance-handovers', [
                'salesmanId' => 'SLS-1', 'date' => now()->toDateString(), 'amount' => 100000,
                'method' => 'Tunai', 'items' => [['productId' => 'PRD-1', 'qtyPack' => 9]],
            ])
            ->assertUnprocessable();

        $this->assertSame(8, AppRecord::where('collection', 'app_salesman_stock')->first()->payload['qtyPack']);
        $this->assertSame(0, AppRecord::where('collection', 'app_deposits')->count());
        $this->assertSame(0, AppRecord::where('collection', 'app_finance_handovers')->count());
    }
}
