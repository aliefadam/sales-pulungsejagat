<?php

namespace Tests\Feature;

use Tests\TestCase;

class PwaAssetsTest extends TestCase
{
    public function test_install_manifest_has_valid_icons_and_the_app_has_a_startup_screen(): void
    {
        $manifest = json_decode(file_get_contents(public_path('manifest.webmanifest')), true, 512, JSON_THROW_ON_ERROR);

        $this->assertSame('standalone', $manifest['display']);
        $this->assertSame('/', $manifest['start_url']);
        $this->assertSame('#ffffff', $manifest['background_color']);
        $this->assertSame('#ffffff', $manifest['theme_color']);
        foreach ($manifest['icons'] as $icon) {
            $path = public_path(ltrim($icon['src'], '/'));
            $this->assertFileExists($path);
            [$width, $height] = getimagesize($path);
            $this->assertSame($icon['sizes'], "{$width}x{$height}");
        }

        $this->assertFileExists(public_path('sw.js'));
        $this->assertFileExists(public_path('offline.html'));
        $this->get('/')->assertOk()
            ->assertSee('rel="manifest"', false)
            ->assertSee('id="startup-splash"', false)
            ->assertSee('.pwa-standalone #startup-splash { display: flex; }', false)
            ->assertSee('background: #fff; color: #0f172a', false);
    }
}
