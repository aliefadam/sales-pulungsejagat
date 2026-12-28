<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class StockIssueTest extends TestCase
{
    use RefreshDatabase;

    private function prepareRecords(): User
    {
        $user = User::factory()->create(['username' => 'finance-test', 'role' => 'finance', 'active' => true]);
        AppRecord::create(['collection' => 'app_salesmen', 'record_id' => 'SLS-1', 'payload' => ['id' => 'SLS-1', 'name' => 'Sales Demo', 'active' => true]]);
        AppRecord::create(['collection' => 'app_products', 'record_id' => 'PRD-1', 'payload' => ['id' => 'PRD-1', 'brand' => 'Demo', 'variant' => 'A', 'active' => true]]);
        AppRecord::create(['collection' => 'app_warehouse_stock', 'record_id' => 'WS-PRD-1', 'payload' => ['id' => 'WS-PRD-1', 'productId' => 'PRD-1', 'qtyPack' => 12]]);

        return $user;
    }

    public function test_finance_issues_stock_immediately(): void
    {
        $this->actingAs($this->prepareRecords())
            ->postJson('/api/stock-issues', ['salesmanId' => 'SLS-1', 'items' => [['productId' => 'PRD-1', 'requestedPack' => 5]]])
            ->assertCreated()
            ->assertJsonPath('data.status', 'Issued')
            ->assertJsonPath('data.items.0.issuedPack', 5);

        $this->assertSame(7, AppRecord::where('collection', 'app_warehouse_stock')->first()->payload['qtyPack']);
        $this->assertSame(5, AppRecord::where('collection', 'app_salesman_stock')->first()->payload['qtyPack']);
        $this->assertSame(2, AppRecord::where('collection', 'app_stock_movements')->count());
    }

    public function test_insufficient_stock_does_not_create_partial_issue(): void
    {
        $this->actingAs($this->prepareRecords())
            ->postJson('/api/stock-issues', ['salesmanId' => 'SLS-1', 'items' => [['productId' => 'PRD-1', 'requestedPack' => 20]]])
            ->assertUnprocessable();

        $this->assertSame(12, AppRecord::where('collection', 'app_warehouse_stock')->first()->payload['qtyPack']);
        $this->assertSame(0, AppRecord::where('collection', 'app_stock_requests')->count());
        $this->assertSame(0, AppRecord::where('collection', 'app_stock_movements')->count());
    }

    public function test_stock_issue_numbers_are_sequential(): void
    {
        $this->actingAs($this->prepareRecords());
        $input = ['salesmanId' => 'SLS-1', 'items' => [['productId' => 'PRD-1', 'requestedPack' => 5]]];
        $first = $this->postJson('/api/stock-issues', $input)->assertCreated()->json('data.no');
        $second = $this->postJson('/api/stock-issues', $input)->assertCreated()->json('data.no');

        $date = now('Asia/Jakarta')->format('Ymd');
        $this->assertSame("ISS-{$date}-0001", $first);
        $this->assertSame("ISS-{$date}-0002", $second);
    }
}
