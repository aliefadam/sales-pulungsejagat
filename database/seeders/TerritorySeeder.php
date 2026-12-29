<?php

namespace Database\Seeders;

use App\Models\AppRecord;
use Illuminate\Database\Seeder;

class TerritorySeeder extends Seeder
{
    public function run(): void
    {
        foreach (['KUDUS', 'PATI'] as $name) {
            $id = 'TRW-'.$name;
            $record = AppRecord::withTrashed()->firstOrNew(['collection' => 'app_territories', 'record_id' => $id]);
            $record->payload = [
                'id' => $id,
                'code' => 'WIL-'.$name,
                'name' => $name,
                'description' => '',
                'lat' => 0,
                'lng' => 0,
                'createdAt' => $record->payload['createdAt'] ?? now()->toISOString(),
                'deletedAt' => null,
            ];
            $record->deleted_at = null;
            $record->save();
        }
    }
}
