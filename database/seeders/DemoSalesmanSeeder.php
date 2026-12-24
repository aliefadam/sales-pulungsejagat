<?php

namespace Database\Seeders;

use App\Models\AppRecord;
use Illuminate\Database\Seeder;

class DemoSalesmanSeeder extends Seeder
{
    public function run(): void
    {
        $territory = AppRecord::query()
            ->where('collection', 'app_territories')
            ->first();

        if (! $territory) {
            $territory = AppRecord::firstOrCreate(
                ['collection' => 'app_territories', 'record_id' => 'TRW-DEMO'],
                ['payload' => [
                    'id' => 'TRW-DEMO',
                    'code' => 'WIL-DEMO',
                    'name' => 'Wilayah Demo',
                    'description' => 'Wilayah awal untuk akun salesman demo.',
                    'lat' => -6.2,
                    'lng' => 106.8,
                    'createdAt' => now()->toISOString(),
                ]],
            );
        }

        AppRecord::firstOrCreate(
            ['collection' => 'app_salesmen', 'record_id' => 'SLS-DEMO'],
            ['payload' => [
                'id' => 'SLS-DEMO',
                'userId' => 'USR-SALESMAN',
                'name' => 'Salesman Demo',
                'username' => 'sales1',
                'phone' => '081234567890',
                'address' => 'Alamat demo untuk operasional salesman.',
                'territoryId' => $territory->payload['id'],
                'dailyTargetSlop' => 10,
                'active' => true,
                'createdAt' => now()->toISOString(),
            ]],
        );
    }
}
