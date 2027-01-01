<?php

namespace Database\Seeders;

use App\Models\AppRecord;
use App\Models\User;
use App\Support\FrontendPassword;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class AccountSeeder extends Seeder
{
    public function run(): void
    {
        DB::transaction(function (): void {
            $now = now()->toISOString();
            $this->call(TerritorySeeder::class);

            // Only retire records created by the previous account seeders.
            AppRecord::query()->where('collection', 'app_users')->whereIn('record_id', ['USR-WAREHOUSE', 'USR-SALESMAN'])->delete();
            AppRecord::query()->where('collection', 'app_salesmen')->where('record_id', 'SLS-DEMO')->delete();
            User::query()->where('username', 'gudang1')->where('role', 'warehouse')->update(['active' => false]);

            $oldTerritory = AppRecord::query()->where('collection', 'app_territories')->where('record_id', 'TRW-DEMO')->first();
            if ($oldTerritory) {
                $stillUsed = AppRecord::query()->where('collection', 'app_salesmen')->get()
                    ->contains(fn (AppRecord $record) => ($record->payload['territoryId'] ?? null) === 'TRW-DEMO');
                if (! $stillUsed) $oldTerritory->delete();
            }

            $accounts = [
                ['id' => 'USR-SUPERADMIN', 'name' => 'Alief adam', 'username' => 'superadmin', 'password' => '210703', 'role' => 'superadmin'],
                ['id' => 'USR-ADMIN', 'name' => 'Nadia Putri', 'username' => 'admin', 'password' => 'admin123', 'role' => 'admin'],
                ['id' => 'USR-FINANCE', 'name' => 'Dewi Anggraini', 'username' => 'finance', 'password' => 'finance123', 'role' => 'finance'],
                ['id' => 'USR-SUPERVISOR', 'name' => 'Fajar Mahendra', 'username' => 'spv1', 'password' => 'spv123', 'role' => 'supervisor'],
            ];
            $salesNames = ['Andi Saputra', 'Bima Prakoso', 'Citra Permata', 'Dimas Setiawan', 'Eka Nugraha', 'Farhan Hidayat'];
            foreach ($salesNames as $index => $name) {
                $number = $index + 1;
                $accounts[] = [
                    'id' => sprintf('USR-SALES-%02d', $number), 'name' => $name,
                    'username' => 'sales'.$number, 'password' => 'sales123', 'role' => 'salesman',
                ];
            }

            foreach ($accounts as $account) {
                User::updateOrCreate(['username' => $account['username']], [
                    'name' => $account['name'], 'email' => $account['username'].'@pulungsejagat.test',
                    'password' => $account['password'], 'role' => $account['role'], 'active' => true,
                ]);

                $record = AppRecord::withTrashed()->firstOrNew(['collection' => 'app_users', 'record_id' => $account['id']]);
                $record->payload = [
                    'id' => $account['id'], 'createdAt' => $record->payload['createdAt'] ?? $now, 'deletedAt' => null,
                    'name' => $account['name'], 'username' => $account['username'],
                    'passwordHash' => FrontendPassword::hash($account['password']),
                    'role' => $account['role'], 'phone' => '', 'active' => true,
                ];
                $record->deleted_at = null;
                $record->save();

                if ($account['role'] !== 'salesman') continue;
                $salesmanId = sprintf('SLS-%02d', (int) substr($account['username'], 5));
                $salesman = AppRecord::withTrashed()->firstOrNew(['collection' => 'app_salesmen', 'record_id' => $salesmanId]);
                $salesman->payload = [
                    'id' => $salesmanId, 'createdAt' => $salesman->payload['createdAt'] ?? $now, 'deletedAt' => null,
                    'userId' => $account['id'], 'name' => $account['name'], 'username' => $account['username'],
                    'phone' => '', 'address' => '',
                    'territoryId' => (int) substr($account['username'], 5) <= 3 ? 'TRW-KUDUS' : 'TRW-PATI',
                    'dailyTargetSlop' => 10, 'active' => true,
                ];
                $salesman->deleted_at = null;
                $salesman->save();
            }

            $oldDefault = AppRecord::query()->where('collection', 'app_territories')->where('record_id', 'TRW-UTAMA')->first();
            if ($oldDefault) {
                $usedBySalesman = AppRecord::query()->where('collection', 'app_salesmen')->get()
                    ->contains(fn (AppRecord $record) => ($record->payload['territoryId'] ?? null) === 'TRW-UTAMA');
                $usedByOutlet = AppRecord::query()->where('collection', 'app_outlets')->get()
                    ->contains(fn (AppRecord $record) => ($record->payload['territoryId'] ?? null) === 'TRW-UTAMA');
                if (! $usedBySalesman && ! $usedByOutlet) $oldDefault->delete();
            }

            AppRecord::firstOrCreate(
                ['collection' => 'app_settings', 'record_id' => 'SETTINGS'],
                ['payload' => [
                    'id' => 'SETTINGS', 'companyName' => 'Pulung Sejagat',
                    'gpsIntervalSec' => 30, 'lowStockThreshold' => 200, 'depositAccount' => '',
                    'accentColor' => '#166534',
                ]],
            );
        });
    }

}
