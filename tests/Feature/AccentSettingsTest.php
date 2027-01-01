<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AccentSettingsTest extends TestCase
{
    use RefreshDatabase;

    public function test_only_superadmin_can_change_the_shared_accent_and_it_persists(): void
    {
        $payload = ['id' => 'SETTINGS', 'companyName' => 'Pulung Sejagat', 'accentColor' => '#047857'];

        $this->actingAs(User::factory()->create(['username' => 'admin-accent', 'role' => 'admin']))
            ->postJson('/api/data/app_settings', ['id' => 'SETTINGS', 'payload' => $payload])
            ->assertForbidden();

        $this->actingAs(User::factory()->create(['username' => 'superadmin-accent', 'role' => 'superadmin']))
            ->postJson('/api/data/app_settings', ['id' => 'SETTINGS', 'payload' => $payload])
            ->assertSuccessful();

        $this->assertSame('#047857', AppRecord::where('collection', 'app_settings')->where('record_id', 'SETTINGS')->firstOrFail()->payload['accentColor']);

        $this->actingAs(User::factory()->create(['username' => 'salesman-accent', 'role' => 'salesman']))
            ->getJson('/api/data?collection=app_settings')
            ->assertOk()
            ->assertJsonPath('data.app_settings.0.accentColor', '#047857');
    }
}
