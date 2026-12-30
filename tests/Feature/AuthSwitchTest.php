<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AuthSwitchTest extends TestCase
{
    use RefreshDatabase;

    public function test_login_logout_and_login_as_another_account_in_one_browser_session(): void
    {
        foreach (['sales1' => 'salesman', 'admin' => 'admin'] as $username => $role) {
            User::create([
                'name' => $username, 'username' => $username, 'email' => $username.'@example.test',
                'password' => 'password123', 'role' => $role, 'active' => true,
            ]);
        }

        $this->getJson('/api/auth/csrf')->assertOk()->assertJsonStructure(['token']);
        $this->postJson('/api/auth/login', ['username' => 'sales1', 'password' => 'password123'])->assertOk();
        $this->getJson('/api/auth/user')->assertJsonPath('username', 'sales1');
        $this->postJson('/api/auth/logout')->assertNoContent();
        $this->getJson('/api/auth/user')->assertUnauthorized();

        $this->getJson('/api/auth/csrf')->assertOk()->assertJsonStructure(['token']);
        $this->postJson('/api/auth/login', ['username' => 'admin', 'password' => 'password123'])->assertOk();
        $this->getJson('/api/auth/user')->assertJsonPath('username', 'admin');
    }

    public function test_logout_clears_session_without_querying_the_user_and_can_be_repeated(): void
    {
        $user = User::create([
            'name' => 'Andi', 'username' => 'andi', 'email' => 'andi@example.test',
            'password' => 'password123', 'role' => 'salesman', 'active' => true,
        ]);

        $this->withSession([auth()->guard()->getName() => $user->id]);
        $queries = [];
        DB::listen(function ($query) use (&$queries): void {
            $queries[] = $query->sql;
        });

        $this->postJson('/api/auth/logout')->assertNoContent();
        $this->postJson('/api/auth/logout')->assertNoContent();
        $this->getJson('/api/auth/user')->assertUnauthorized();
        $this->assertSame([], array_values(array_filter($queries, fn ($sql) => str_contains(strtolower($sql), 'users'))));
    }
}
