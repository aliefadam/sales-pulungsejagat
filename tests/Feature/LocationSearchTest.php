<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class LocationSearchTest extends TestCase
{
    use RefreshDatabase;

    public function test_outlet_location_search_is_cached_and_waits_between_queries(): void
    {
        Cache::flush();
        Http::fake(['photon.komoot.io/api*' => Http::response(['features' => [[
            'properties' => ['osm_type' => 'W', 'osm_id' => 123, 'name' => 'Jalan Sunan Kudus', 'city' => 'Kudus', 'state' => 'Jawa Tengah'],
            'geometry' => ['coordinates' => [110.8405, -6.8048]],
        ]]])]);
        $this->actingAs(User::factory()->create(['username' => 'sales-location-search', 'role' => 'salesman', 'active' => true]));

        $this->getJson('/api/locations/search?q=Jalan%20Sunan%20Kudus')
            ->assertOk()->assertJsonPath('data.0.label', 'Jalan Sunan Kudus, Kudus, Jawa Tengah')
            ->assertJsonPath('data.0.lat', -6.8048);
        $this->getJson('/api/locations/search?q=Jalan%20Sunan%20Kudus')->assertOk();
        Http::assertSentCount(1);
        Http::assertSent(fn ($request) => $request['countrycode'] === 'ID' && $request['lang'] === 'default' && $request['limit'] === 5);
        $this->getJson('/api/locations/search?q=Jalan%20Muria')->assertOk();
        Http::assertSentCount(2);
    }

    public function test_search_rejects_invalid_query_and_unrelated_role(): void
    {
        $this->actingAs(User::factory()->create(['username' => 'admin-location-search', 'role' => 'admin', 'active' => true]))
            ->getJson('/api/locations/search?q=x')->assertUnprocessable();
        $this->actingAs(User::factory()->create(['username' => 'finance-location-search', 'role' => 'finance', 'active' => true]))
            ->getJson('/api/locations/search?q=Kudus')->assertForbidden();
    }
}
