<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use App\Models\User;
use App\Support\FrontendPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class ChangePasswordTest extends TestCase
{
    use RefreshDatabase;

    public function test_password_change_updates_both_account_records_and_ends_session(): void
    {
        $user = User::create([
            'name' => 'Andi Saputra', 'username' => 'sales1', 'email' => 'sales1@example.test',
            'role' => 'salesman', 'active' => true, 'password' => 'oldpass123',
        ]);
        AppRecord::create(['collection' => 'app_users', 'record_id' => 'USR-SALES-01', 'payload' => [
            'id' => 'USR-SALES-01', 'username' => 'sales1', 'passwordHash' => FrontendPassword::hash('oldpass123'),
        ]]);

        $this->postJson('/api/auth/change-password', [
            'currentPassword' => 'oldpass123', 'newPassword' => 'newpass123', 'newPassword_confirmation' => 'newpass123',
        ])->assertUnauthorized();
        $this->actingAs($user)->postJson('/api/auth/change-password', [
            'currentPassword' => 'wrongpass', 'newPassword' => 'newpass123', 'newPassword_confirmation' => 'newpass123',
        ])->assertUnprocessable()->assertJsonValidationErrors('currentPassword');
        $this->actingAs($user)->postJson('/api/auth/change-password', [
            'currentPassword' => 'oldpass123', 'newPassword' => 'newpass123', 'newPassword_confirmation' => 'mismatch',
        ])->assertUnprocessable()->assertJsonValidationErrors('newPassword');
        $this->assertTrue(Hash::check('oldpass123', $user->fresh()->password));

        $this->actingAs($user)->postJson('/api/auth/change-password', [
            'currentPassword' => 'oldpass123', 'newPassword' => 'newpass123', 'newPassword_confirmation' => 'newpass123',
        ])->assertNoContent();
        $this->assertTrue(Hash::check('newpass123', $user->fresh()->password));
        $this->assertSame(FrontendPassword::hash('newpass123'), AppRecord::where('collection', 'app_users')->firstOrFail()->payload['passwordHash']);
        $this->getJson('/api/auth/user')->assertUnauthorized();
        $this->postJson('/api/auth/login', ['username' => 'sales1', 'password' => 'oldpass123'])->assertUnprocessable();
        $this->postJson('/api/auth/login', ['username' => 'sales1', 'password' => 'newpass123'])->assertOk();
    }
}
