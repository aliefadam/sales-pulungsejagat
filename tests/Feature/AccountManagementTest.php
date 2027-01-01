<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use App\Models\User;
use Database\Seeders\AccountSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AccountManagementTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_can_create_sales_and_admin_accounts_that_can_log_in(): void
    {
        $this->seed(AccountSeeder::class);
        $admin = User::where('username', 'admin')->firstOrFail();

        $sales = $this->actingAs($admin)->postJson('/api/accounts', [
            'name' => 'Reno Pratama', 'username' => 'reno1', 'role' => 'salesman',
            'phone' => '081234567890', 'password' => 'reno123', 'active' => true,
            'address' => 'Jalan Melati Nomor 10', 'territoryId' => 'TRW-KUDUS', 'dailyTargetSlop' => 12,
        ])->assertOk()->json('data');
        $this->assertSame($sales['user']['id'], $sales['salesman']['userId']);
        $this->assertSame('reno1', AppRecord::where('collection', 'app_salesmen')->where('record_id', $sales['salesman']['id'])->firstOrFail()->payload['username']);
        $this->assertTrue(Hash::check('reno123', User::where('username', 'reno1')->firstOrFail()->password));

        $updated = $this->actingAs($admin)->postJson('/api/accounts', [
            'id' => $sales['user']['id'], 'name' => 'Reno Wijaya', 'username' => 'reno1', 'role' => 'salesman',
            'phone' => '081234567890', 'password' => 'reno456', 'active' => true,
            'address' => 'Jalan Melati Nomor 11', 'territoryId' => 'TRW-KUDUS', 'dailyTargetSlop' => 15,
        ])->assertOk()->json('data');
        $this->assertSame($sales['salesman']['id'], $updated['salesman']['id']);
        $this->assertSame(15, $updated['salesman']['dailyTargetSlop']);
        $this->assertTrue(Hash::check('reno456', User::where('username', 'reno1')->firstOrFail()->password));

        $this->actingAs($admin)->postJson('/api/accounts', [
            'name' => 'Tari Utami', 'username' => 'tariadmin', 'role' => 'admin',
            'phone' => '081234567891', 'password' => 'tari123', 'active' => true,
        ])->assertOk();
        $this->assertTrue(Hash::check('tari123', User::where('username', 'tariadmin')->firstOrFail()->password));

        $this->actingAs($admin)->patchJson('/api/accounts/'.$sales['user']['id'].'/status')->assertOk()->assertJsonPath('data.user.active', false)->assertJsonPath('data.salesman.active', false);
        $this->assertFalse(User::where('username', 'reno1')->firstOrFail()->active);
    }

    public function test_superadmin_cannot_be_created_or_edited_from_user_management(): void
    {
        $this->seed(AccountSeeder::class);
        $admin = User::where('username', 'admin')->firstOrFail();

        $this->actingAs($admin)->postJson('/api/accounts', [
            'name' => 'Admin Palsu', 'username' => 'adminpalsu', 'role' => 'superadmin',
            'phone' => '081234567890', 'password' => 'password123', 'active' => true,
        ])->assertUnprocessable();

        $this->actingAs($admin)->patchJson('/api/accounts/USR-SUPERADMIN/status')->assertForbidden();
    }

    public function test_admin_and_superadmin_can_delete_accounts_without_erasing_transaction_history(): void
    {
        $this->seed(AccountSeeder::class);
        AppRecord::create(['collection' => 'app_sales', 'record_id' => 'SALE-HISTORY', 'payload' => ['id' => 'SALE-HISTORY', 'salesmanId' => 'SLS-01']]);

        $admin = User::where('username', 'admin')->firstOrFail();
        $this->actingAs($admin)->deleteJson('/api/accounts/USR-SALES-01')->assertOk();
        $this->assertDatabaseMissing('users', ['username' => 'sales1']);
        $this->assertSoftDeleted('app_records', ['collection' => 'app_users', 'record_id' => 'USR-SALES-01']);
        $this->assertSoftDeleted('app_records', ['collection' => 'app_salesmen', 'record_id' => 'SLS-01']);
        $this->assertDatabaseHas('app_records', ['collection' => 'app_sales', 'record_id' => 'SALE-HISTORY']);

        $superadmin = User::where('username', 'superadmin')->firstOrFail();
        $this->actingAs($superadmin)->deleteJson('/api/accounts/USR-ADMIN')->assertOk();
        $this->assertDatabaseMissing('users', ['username' => 'admin']);
        $this->actingAs(User::where('username', 'finance')->firstOrFail())
            ->deleteJson('/api/accounts/USR-SUPERVISOR')->assertForbidden();
        $this->actingAs($superadmin)->deleteJson('/api/accounts/USR-SUPERADMIN')->assertForbidden();
    }

    public function test_admin_can_deactivate_own_account_and_session_ends(): void
    {
        $this->seed(AccountSeeder::class);
        $admin = User::where('username', 'admin')->firstOrFail();

        $this->actingAs($admin)->patchJson('/api/accounts/USR-ADMIN/status')
            ->assertOk()->assertJsonPath('data.user.active', false);
        $this->assertFalse($admin->fresh()->active);
        $this->assertGuest();
    }
}
