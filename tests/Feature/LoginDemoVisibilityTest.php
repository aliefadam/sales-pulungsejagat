<?php

namespace Tests\Feature;

use Tests\TestCase;

class LoginDemoVisibilityTest extends TestCase
{
    public function test_production_login_does_not_send_seed_credentials_to_browser(): void
    {
        app()->detectEnvironment(fn () => 'production');

        $this->get('/login')->assertOk()
            ->assertDontSee('id="seed-accounts"', false)
            ->assertDontSee('sales123');
    }

    public function test_local_login_supplies_seed_accounts(): void
    {
        app()->detectEnvironment(fn () => 'local');

        $this->get('/login')->assertOk()
            ->assertSee('id="seed-accounts"', false)
            ->assertSee('sales123');
    }
}
