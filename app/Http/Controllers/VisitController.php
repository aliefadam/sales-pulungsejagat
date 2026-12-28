<?php

namespace App\Http\Controllers;

use App\Models\AppRecord;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class VisitController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        abort_unless($request->user()?->role === 'salesman', 403);
        $input = $request->validate([
            'outletId' => ['required', 'string'],
            'result' => ['required', 'in:Toko Tutup,Pemilik Tidak Ada,Tidak Ingin Membeli,Stok Masih Tersedia,Alasan Lainnya'],
            'note' => ['required', 'string', 'min:5', 'max:2000'],
            'photoIds' => ['required', 'array', 'min:1', 'max:3'],
            'photoIds.*' => ['required', 'string', 'regex:/^[A-Za-z0-9]+$/', 'distinct'],
            'lat' => ['nullable', 'numeric', 'between:-90,90'],
            'lng' => ['nullable', 'numeric', 'between:-180,180'],
        ]);

        $actor = $request->user();
        $salesman = AppRecord::query()->where('collection', 'app_salesmen')->get()->pluck('payload')
            ->first(fn ($row) => ($row['username'] ?? null) === $actor->username && ($row['active'] ?? false));
        if (! $salesman) throw ValidationException::withMessages(['salesman' => 'Akun tidak terhubung dengan salesman aktif.']);

        $outlet = AppRecord::query()->where('collection', 'app_outlets')->where('record_id', $input['outletId'])->first()?->payload;
        if (! $outlet || ($outlet['salesmanId'] ?? null) !== $salesman['id'] || ($outlet['status'] ?? null) === 'Diarsipkan') {
            throw ValidationException::withMessages(['outletId' => 'Outlet tidak tersedia untuk salesman ini.']);
        }

        foreach ($input['photoIds'] as $photoId) {
            $exists = collect(['jpg', 'png', 'webp'])->contains(fn ($ext) => Storage::disk('local')->exists('visit-photos/'.$photoId.'.'.$ext));
            if (! $exists) throw ValidationException::withMessages(['photoIds' => 'Salah satu foto kunjungan tidak ditemukan.']);
        }

        $now = now()->toISOString();
        $id = 'VST-'.Str::upper(Str::ulid());
        $visit = [
            'id' => $id, 'createdAt' => $now, 'outletId' => $input['outletId'],
            'salesmanId' => $salesman['id'], 'date' => now('Asia/Jakarta')->toDateString(), 'ts' => $now,
            'lat' => $input['lat'] ?? ($outlet['lat'] ?? null),
            'lng' => $input['lng'] ?? ($outlet['lng'] ?? null),
            'result' => $input['result'], 'note' => trim($input['note']),
            'saleId' => null, 'photoId' => $input['photoIds'][0], 'photoIds' => $input['photoIds'],
        ];
        AppRecord::create(['collection' => 'app_visits', 'record_id' => $id, 'payload' => $visit]);

        return response()->json(['data' => $visit], 201);
    }
}
