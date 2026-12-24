<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreRecordRequest;
use App\Http\Resources\AppRecordResource;
use App\Services\RecordService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class RecordController extends Controller
{
    public function __construct(private readonly RecordService $records) {}

    public function index(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->records->all($request->string('collection')->toString() ?: null)]);
    }

    public function store(StoreRecordRequest $request, string $collection): AppRecordResource
    {
        abort_if($collection === 'app_daily_closings' || $collection === 'app_finance_handovers', 403, 'Gunakan alur closing yang tersedia.');
        return new AppRecordResource($this->records->upsert($collection, $request->validated('payload')));
    }

    public function destroy(Request $request, string $collection, string $id): JsonResponse
    {
        $this->records->delete($collection, $id);
        return response()->json(['message' => 'Record dihapus.']);
    }
}
