<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class OutletPhotoTest extends TestCase
{
    use RefreshDatabase;

    public function test_photo_is_available_after_outlet_is_saved_and_restricted_to_its_salesman(): void
    {
        Storage::fake('local');
        $owner = User::factory()->create(['username' => 'sales-outlet-photo', 'role' => 'salesman', 'active' => true]);
        AppRecord::create([
            'collection' => 'app_salesmen', 'record_id' => 'SM-1',
            'payload' => ['id' => 'SM-1', 'username' => $owner->username, 'active' => true],
        ]);

        $photoId = $this->actingAs($owner)
            ->post('/api/outlet-photos', ['photo' => UploadedFile::fake()->image('outlet.jpg', 400, 300)], ['Accept' => 'application/json'])
            ->assertCreated()->json('data.id');
        Storage::disk('local')->assertExists('outlet-photos/'.$photoId.'.jpg');
        $this->get('/api/outlet-photos/'.$photoId)->assertNotFound();

        AppRecord::create([
            'collection' => 'app_outlets', 'record_id' => 'OUT-1',
            'payload' => ['id' => 'OUT-1', 'salesmanId' => 'SM-1', 'photoId' => $photoId],
        ]);
        $this->get('/api/outlet-photos/'.$photoId)->assertOk()->assertHeader('Content-Type', 'image/jpeg');

        $other = User::factory()->create(['username' => 'other-sales-photo', 'role' => 'salesman', 'active' => true]);
        $this->actingAs($other)->get('/api/outlet-photos/'.$photoId)->assertForbidden();
    }
}
