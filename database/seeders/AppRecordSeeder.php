<?php

namespace Database\Seeders;

use App\Models\AppRecord;
use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class AppRecordSeeder extends Seeder
{
    public function run(): void
    {
        $accounts = [
            ['id' => 'USR-SUPERADMIN', 'name' => 'Super Administrator', 'username' => 'superadmin', 'password' => 'super123', 'role' => 'superadmin'],
            ['id' => 'USR-ADMIN', 'name' => 'Administrator', 'username' => 'admin', 'password' => 'admin123', 'role' => 'admin'],
            ['id' => 'USR-WAREHOUSE', 'name' => 'Gudang Utama', 'username' => 'gudang1', 'password' => 'gudang123', 'role' => 'warehouse'],
            ['id' => 'USR-FINANCE', 'name' => 'Finance', 'username' => 'finance', 'password' => 'finance123', 'role' => 'finance'],
            ['id' => 'USR-SUPERVISOR', 'name' => 'Supervisor Lapangan', 'username' => 'spv1', 'password' => 'spv123', 'role' => 'supervisor'],
            ['id' => 'USR-SALESMAN', 'name' => 'Salesman Demo', 'username' => 'sales1', 'password' => 'sales123', 'role' => 'salesman'],
        ];

        foreach ($accounts as $account) {
            User::updateOrCreate(['username' => $account['username']], [
                'name' => $account['name'], 'email' => $account['username'].'@mahkota.test',
                'password' => Hash::make($account['password']), 'role' => $account['role'], 'active' => true,
            ]);
            AppRecord::updateOrCreate(
                ['collection' => 'app_users', 'record_id' => $account['id']],
                ['payload' => ['id' => $account['id'], 'name' => $account['name'], 'username' => $account['username'], 'passwordHash' => $account['password'], 'role' => $account['role'], 'phone' => '', 'active' => true]],
            );
        }

        AppRecord::updateOrCreate(
            ['collection' => 'app_settings', 'record_id' => 'SETTINGS'],
            ['payload' => ['id' => 'SETTINGS', 'companyName' => 'Pulung Sejagat', 'gpsIntervalSec' => 30, 'lowStockThreshold' => 200, 'depositAccount' => 'BCA 123-456-7890 a.n. PT Mahkota Tembakau Nusantara']],
        );
    }
}
