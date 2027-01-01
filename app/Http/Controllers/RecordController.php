<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreRecordRequest;
use App\Http\Resources\AppRecordResource;
use App\Models\AppRecord;
use App\Services\RecordService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class RecordController extends Controller
{
    public function __construct(private readonly RecordService $records) {}

    public function index(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->records->all($request->string('collection')->toString() ?: null, $request->user())]);
    }

    public function store(StoreRecordRequest $request, string $collection): AppRecordResource
    {
        abort_if($collection === 'app_daily_closings' || $collection === 'app_finance_handovers', 403, 'Gunakan alur closing yang tersedia.');
        abort_if($collection === 'app_users', 403, 'Gunakan alur pengelolaan akun yang tersedia.');
        if ($collection === 'app_salesmen') {
            abort_unless(in_array($request->user()->role, ['admin', 'superadmin'], true), 403);
        }
        if ($collection === 'app_settings') {
            abort_unless($request->user()->role === 'superadmin', 403);
        }
        $payload = $request->validated('payload');
        if ($collection === 'app_settings' && isset($payload['accentColor'])) {
            abort_unless(in_array($payload['accentColor'], ['#166534', '#047857', '#1b3361', '#0f766e', '#6d28d9', '#b91c1c', '#92400e'], true), 422, 'Warna aksen tidak valid.');
        }
        abort_unless(($payload['id'] ?? null) === $request->validated('id'), 422, 'ID record tidak sesuai.');
        if ($collection === 'app_outlets') {
            abort_unless(in_array($request->user()->role, ['salesman', 'admin', 'superadmin'], true), 403);
            if ($request->user()->role === 'salesman') {
                $salesmanId = $this->records->salesmanId($request->user());
                $existing = AppRecord::query()->where('collection', $collection)->where('record_id', $payload['id'])->first();
                abort_unless($salesmanId && ($payload['salesmanId'] ?? null) === $salesmanId &&
                    (! $existing || ($existing->payload['salesmanId'] ?? null) === $salesmanId), 403);
            }
        }
        return new AppRecordResource($this->records->upsert($collection, $payload));
    }

    public function destroy(Request $request, string $collection, string $id): JsonResponse
    {
        abort_if($collection === 'app_settings', 403, 'Pengaturan tidak dapat dihapus.');
        abort_if($collection === 'app_users', 403, 'Gunakan alur pengelolaan akun yang tersedia.');
        if ($collection === 'app_salesmen') {
            abort_unless(in_array($request->user()->role, ['admin', 'superadmin'], true), 403);
        }
        if ($collection === 'app_outlets') {
            abort_unless(in_array($request->user()->role, ['salesman', 'admin', 'superadmin'], true), 403);
            if ($request->user()->role === 'salesman') {
                $existing = AppRecord::query()->where('collection', $collection)->where('record_id', $id)->first();
                abort_unless($existing && ($existing->payload['salesmanId'] ?? null) === $this->records->salesmanId($request->user()), 403);
            }
        }
        $this->records->delete($collection, $id);
        return response()->json(['message' => 'Record dihapus.']);
    }
}
