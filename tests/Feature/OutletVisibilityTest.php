<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class OutletVisibilityTest extends TestCase
{
    use RefreshDatabase;

    private function salesman(string $username, string $id): User
    {
        $user = User::create([
            'name' => $username, 'username' => $username, 'email' => $username.'@example.test',
            'password' => 'password', 'role' => 'salesman', 'active' => true,
        ]);
        AppRecord::create(['collection' => 'app_salesmen', 'record_id' => $id,
            'payload' => ['id' => $id, 'username' => $username, 'userId' => 'USR-'.$id]]);
        AppRecord::create(['collection' => 'app_users', 'record_id' => 'USR-'.$id,
            'payload' => ['id' => 'USR-'.$id, 'username' => $username, 'role' => 'salesman']]);
        return $user;
    }

    public function test_salesman_only_receives_their_own_outlets_and_records(): void
    {
        $salesA = $this->salesman('salesa', 'SLS-A');
        $salesB = $this->salesman('salesb', 'SLS-B');
        foreach (['A', 'B'] as $suffix) {
            AppRecord::create(['collection' => 'app_outlets', 'record_id' => 'OUT-'.$suffix,
                'payload' => ['id' => 'OUT-'.$suffix, 'name' => 'Outlet '.$suffix, 'salesmanId' => 'SLS-'.$suffix]]);
            AppRecord::create(['collection' => 'app_visits', 'record_id' => 'VST-'.$suffix,
                'payload' => ['id' => 'VST-'.$suffix, 'outletId' => 'OUT-'.$suffix, 'salesmanId' => 'SLS-'.$suffix]]);
        }

        $this->getJson('/api/data')->assertUnauthorized();
        $this->actingAs($salesA)->getJson('/api/data')->assertOk()
            ->assertJsonCount(1, 'data.app_outlets')->assertJsonCount(1, 'data.app_visits')
            ->assertJsonCount(1, 'data.app_users')->assertJsonPath('data.app_outlets.0.id', 'OUT-A');
        $this->actingAs($salesB)->getJson('/api/data?collection=app_outlets')->assertOk()
            ->assertJsonCount(1, 'data.app_outlets')->assertJsonPath('data.app_outlets.0.id', 'OUT-B');

        $admin = User::create(['name' => 'Admin', 'username' => 'admin', 'email' => 'admin@example.test',
            'password' => 'password', 'role' => 'admin', 'active' => true]);
        $this->actingAs($admin)->getJson('/api/data?collection=app_outlets')->assertJsonCount(2, 'data.app_outlets');
    }

    public function test_salesman_cannot_change_or_delete_another_salesmans_outlet(): void
    {
        $salesA = $this->salesman('salesa', 'SLS-A');
        $salesB = $this->salesman('salesb', 'SLS-B');
        AppRecord::create(['collection' => 'app_outlets', 'record_id' => 'OUT-A',
            'payload' => ['id' => 'OUT-A', 'name' => 'Outlet A', 'salesmanId' => 'SLS-A']]);

        $this->actingAs($salesB)->postJson('/api/data/app_outlets', [
            'id' => 'OUT-A', 'payload' => ['id' => 'OUT-A', 'name' => 'Diubah', 'salesmanId' => 'SLS-B'],
        ])->assertForbidden();
        $this->actingAs($salesB)->deleteJson('/api/data/app_outlets/OUT-A')->assertForbidden();
        $this->actingAs($salesB)->postJson('/api/data/app_salesmen', [
            'id' => 'SLS-A', 'payload' => ['id' => 'SLS-A', 'username' => 'salesb'],
        ])->assertForbidden();
        $this->assertSame('Outlet A', AppRecord::where('record_id', 'OUT-A')->first()->payload['name']);

        $this->actingAs($salesA)->postJson('/api/data/app_outlets', [
            'id' => 'OUT-A', 'payload' => ['id' => 'OUT-A', 'name' => 'Outlet A Baru', 'salesmanId' => 'SLS-A'],
        ])->assertOk();
    }

    public function test_login_session_can_load_only_its_own_outlet(): void
    {
        $this->salesman('salesa', 'SLS-A');
        $this->salesman('salesb', 'SLS-B');
        foreach (['A', 'B'] as $suffix) {
            AppRecord::create(['collection' => 'app_outlets', 'record_id' => 'OUT-'.$suffix,
                'payload' => ['id' => 'OUT-'.$suffix, 'salesmanId' => 'SLS-'.$suffix]]);
        }

        $this->postJson('/api/auth/login', ['username' => 'salesa', 'password' => 'password'])->assertOk();
        $this->getJson('/api/data?collection=app_outlets')->assertOk()
            ->assertJsonCount(1, 'data.app_outlets')->assertJsonPath('data.app_outlets.0.id', 'OUT-A');
    }
}
