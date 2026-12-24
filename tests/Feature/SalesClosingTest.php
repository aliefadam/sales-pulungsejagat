<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SalesClosingTest extends TestCase
{
    use RefreshDatabase;

    public function test_sales_cannot_close_before_finance_records_handover(): void
    {
        $user = User::factory()->create(['username' => 'sales1', 'role' => 'salesman', 'active' => true]);
        AppRecord::create(['collection' => 'app_salesmen', 'record_id' => 'SLS-1', 'payload' => ['id' => 'SLS-1', 'username' => 'sales1', 'active' => true]]);

        $this->actingAs($user)
            ->postJson('/api/sales-closing', ['salesmanId' => 'SLS-1', 'date' => now()->toDateString()])
            ->assertUnprocessable();
        $this->assertSame(0, AppRecord::where('collection', 'app_daily_closings')->count());
    }

    public function test_sales_can_close_after_finance_records_cash_and_all_remaining_goods(): void
    {
        $finance = User::factory()->create(['username' => 'finance-test', 'role' => 'finance', 'active' => true]);
        $sales = User::factory()->create(['username' => 'sales1', 'role' => 'salesman', 'active' => true]);
        AppRecord::create(['collection' => 'app_salesmen', 'record_id' => 'SLS-1', 'payload' => ['id' => 'SLS-1', 'name' => 'Sales Demo', 'username' => 'sales1', 'active' => true]]);
        AppRecord::create(['collection' => 'app_salesman_stock', 'record_id' => 'SS-SLS-1-PRD-1', 'payload' => ['id' => 'SS-SLS-1-PRD-1', 'salesmanId' => 'SLS-1', 'productId' => 'PRD-1', 'qtyPack' => 3]]);

        $this->actingAs($finance)->postJson('/api/finance-handovers', [
            'salesmanId' => 'SLS-1', 'date' => now()->toDateString(), 'amount' => 0,
            'method' => 'Tunai', 'items' => [['productId' => 'PRD-1', 'qtyPack' => 3]],
        ])->assertCreated();

        $this->actingAs($sales)->postJson('/api/sales-closing', [
            'salesmanId' => 'SLS-1', 'date' => now()->toDateString(),
        ])->assertCreated()->assertJsonPath('data.status', 'Selesai');

        $this->actingAs($sales)->postJson('/api/sales-closing', [
            'salesmanId' => 'SLS-1', 'date' => now()->toDateString(),
        ])->assertUnprocessable();
        $this->assertSame(1, AppRecord::where('collection', 'app_daily_closings')->count());
    }
}
