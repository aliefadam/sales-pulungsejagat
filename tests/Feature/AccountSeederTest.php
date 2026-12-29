<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use App\Models\User;
use Database\Seeders\AccountSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AccountSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_account_seed_creates_ten_logins_and_links_six_salesmen(): void
    {
        $this->seed(AccountSeeder::class);
        $this->seed(AccountSeeder::class);

        $this->assertSame(10, User::query()->where('active', true)->count());
        $this->assertSame(6, User::query()->where('role', 'salesman')->count());
        $this->assertSame(0, User::query()->where('role', 'warehouse')->count());
        foreach (['superadmin', 'admin', 'finance', 'supervisor'] as $role) {
            $this->assertSame(1, User::query()->where('role', $role)->count());
        }

        $salesmen = AppRecord::query()->where('collection', 'app_salesmen')->get()->pluck('payload');
        $this->assertCount(6, $salesmen);
        $territories = AppRecord::query()->where('collection', 'app_territories')->get()->pluck('payload');
        $this->assertEqualsCanonicalizing(['WIL-KUDUS', 'WIL-PATI'], $territories->pluck('code')->all());
        $this->assertSame(3, $salesmen->where('territoryId', 'TRW-KUDUS')->count());
        $this->assertSame(3, $salesmen->where('territoryId', 'TRW-PATI')->count());
        foreach (range(1, 6) as $number) {
            $user = AppRecord::query()->where('collection', 'app_users')->get()->pluck('payload')
                ->firstWhere('username', 'sales'.$number);
            $salesman = $salesmen->firstWhere('username', 'sales'.$number);
            $this->assertSame($user['id'], $salesman['userId']);
            $this->assertTrue($salesman['active']);
        }

        $first = User::query()->where('username', 'sales1')->firstOrFail();
        $this->assertTrue(Hash::check('sales123', $first->password));
        $this->assertSame('sim$989c1d5ebde754de', AppRecord::query()->where('collection', 'app_users')->get()->pluck('payload')->firstWhere('username', 'sales1')['passwordHash']);
        $this->postJson('/api/auth/login', ['username' => 'sales1', 'password' => 'sales123'])->assertOk();
    }

    public function test_old_seeded_demo_and_warehouse_accounts_are_retired(): void
    {
        User::factory()->create(['username' => 'gudang1', 'role' => 'warehouse', 'active' => true]);
        AppRecord::create(['collection' => 'app_users', 'record_id' => 'USR-WAREHOUSE', 'payload' => ['id' => 'USR-WAREHOUSE']]);
        AppRecord::create(['collection' => 'app_users', 'record_id' => 'USR-SALESMAN', 'payload' => ['id' => 'USR-SALESMAN']]);
        AppRecord::create(['collection' => 'app_salesmen', 'record_id' => 'SLS-DEMO', 'payload' => ['id' => 'SLS-DEMO']]);

        $this->seed(AccountSeeder::class);

        $this->assertFalse(User::query()->where('username', 'gudang1')->firstOrFail()->active);
        $this->assertSame(0, AppRecord::query()->where('collection', 'app_users')->whereIn('record_id', ['USR-WAREHOUSE', 'USR-SALESMAN'])->count());
        $this->assertSame(0, AppRecord::query()->where('collection', 'app_salesmen')->where('record_id', 'SLS-DEMO')->count());
        $this->assertSame(6, AppRecord::query()->where('collection', 'app_salesmen')->count());
    }
}
