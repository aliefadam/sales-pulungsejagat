<?php

namespace App\Http\Controllers;

use App\Models\AppRecord;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class TransactionCleanupController extends Controller
{
    private const COLLECTIONS = [
        'app_warehouse_stock',
        'app_salesman_stock',
        'app_stock_movements',
        'app_stock_requests',
        'app_stock_returns',
        'app_production_receipts',
        'app_sales',
        'app_payments',
        'app_receivables',
        'app_deposits',
        'app_visits',
        'app_gps_tracking',
        'app_work_sessions',
        'app_daily_closings',
        'app_finance_handovers',
        'app_notifications',
    ];

    public function destroy(Request $request): JsonResponse
    {
        abort_unless($request->user()?->role === 'superadmin', 403, 'Hanya Super Admin yang dapat menghapus data transaksi.');

        $deleted = DB::transaction(function () use ($request): int {
            $count = DB::table('app_records')->whereIn('collection', self::COLLECTIONS)->delete();
            $auditId = 'AUD-'.(string) \Illuminate\Support\Str::uuid();

            AppRecord::create([
                'collection' => 'app_audit_logs',
                'record_id' => $auditId,
                'payload' => [
                    'id' => $auditId,
                    'createdAt' => now()->toISOString(),
                    'userId' => (string) $request->user()->id,
                    'userName' => $request->user()->name,
                    'role' => 'superadmin',
                    'module' => 'Pengaturan',
                    'action' => 'DELETE',
                    'entityId' => 'app_records',
                    'description' => "Menghapus {$count} data transaksi dan aktivitas terkait.",
                    'changes' => '',
                ],
            ]);

            return $count;
        });

        return response()->json(['deleted' => $deleted, 'collections' => self::COLLECTIONS]);
    }
}
