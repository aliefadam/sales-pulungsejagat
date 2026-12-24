<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TransactionCleanupTest extends TestCase
{
    use RefreshDatabase;

    public function test_superadmin_deletes_operational_data_and_preserves_master_data(): void
    {
        $master = ['app_users', 'app_products', 'app_outlets', 'app_salesmen', 'app_territories', 'app_targets', 'app_settings'];
        $transactions = [
            'app_warehouse_stock', 'app_salesman_stock', 'app_stock_movements', 'app_stock_requests',
            'app_stock_returns', 'app_production_receipts', 'app_sales', 'app_payments',
            'app_receivables', 'app_deposits', 'app_visits', 'app_gps_tracking', 'app_work_sessions',
            'app_daily_closings', 'app_finance_handovers', 'app_notifications',
        ];

        foreach (array_merge($master, $transactions, ['app_audit_logs']) as $collection) {
            AppRecord::create(['collection' => $collection, 'record_id' => 'ROW-1', 'payload' => ['id' => 'ROW-1']]);
        }

        $admin = User::factory()->create(['username' => 'superadmin-cleanup', 'role' => 'superadmin']);
        $this->actingAs($admin)->deleteJson('/api/transactions')
            ->assertOk()
            ->assertJsonPath('deleted', count($transactions));

        foreach ($transactions as $collection) {
            $this->assertDatabaseMissing('app_records', ['collection' => $collection, 'record_id' => 'ROW-1']);
        }
        foreach ($master as $collection) {
            $this->assertDatabaseHas('app_records', ['collection' => $collection, 'record_id' => 'ROW-1']);
        }
        $this->assertSame(2, AppRecord::where('collection', 'app_audit_logs')->count());
    }

    public function test_other_roles_cannot_delete_transactions(): void
    {
        AppRecord::create(['collection' => 'app_sales', 'record_id' => 'SALE-1', 'payload' => ['id' => 'SALE-1']]);

        $this->actingAs(User::factory()->create(['username' => 'admin-cleanup', 'role' => 'admin']))
            ->deleteJson('/api/transactions')->assertForbidden();

        $this->assertDatabaseHas('app_records', ['collection' => 'app_sales', 'record_id' => 'SALE-1']);
    }
}
