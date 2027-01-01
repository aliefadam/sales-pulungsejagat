<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuditVisibilityTest extends TestCase
{
    use RefreshDatabase;

    public function test_superadmin_activity_is_hidden_from_audit_data_but_other_roles_remain_visible(): void
    {
        foreach ([
            ['id' => 'AUD-SUPER-LOGIN', 'role' => 'superadmin', 'action' => 'LOGIN'],
            ['id' => 'AUD-SUPER-UPDATE', 'role' => 'superadmin', 'action' => 'UPDATE'],
            ['id' => 'AUD-ADMIN-LOGIN', 'role' => 'admin', 'action' => 'LOGIN'],
        ] as $entry) {
            AppRecord::create(['collection' => 'app_audit_logs', 'record_id' => $entry['id'], 'payload' => $entry]);
        }

        $admin = User::factory()->create(['username' => 'admin-audit', 'role' => 'admin']);
        $this->actingAs($admin)->getJson('/api/data?collection=app_audit_logs')
            ->assertOk()
            ->assertJsonCount(1, 'data.app_audit_logs')
            ->assertJsonPath('data.app_audit_logs.0.id', 'AUD-ADMIN-LOGIN');

        $superadmin = User::factory()->create(['username' => 'superadmin-audit', 'role' => 'superadmin']);
        $this->actingAs($superadmin)->getJson('/api/data')
            ->assertOk()
            ->assertJsonCount(1, 'data.app_audit_logs');

        $this->assertSame(3, AppRecord::where('collection', 'app_audit_logs')->count());
    }
}
