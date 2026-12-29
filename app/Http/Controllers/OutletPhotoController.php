<?php

namespace App\Http\Controllers;

use App\Models\AppRecord;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class OutletPhotoController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        abort_unless(in_array($request->user()?->role, ['salesman', 'admin', 'superadmin'], true), 403);
        $request->validate(['photo' => ['required', 'file', 'mimetypes:image/jpeg,image/png,image/webp', 'max:4096']]);

        $id = (string) Str::ulid();
        $extension = match ($request->file('photo')->getMimeType()) {
            'image/png' => 'png',
            'image/webp' => 'webp',
            default => 'jpg',
        };
        $request->file('photo')->storeAs('outlet-photos', $id.'.'.$extension, 'local');

        return response()->json(['data' => ['id' => $id]], 201);
    }

    public function show(Request $request, string $id): BinaryFileResponse
    {
        $outlet = AppRecord::query()->where('collection', 'app_outlets')
            ->where('payload->photoId', $id)->first();
        abort_unless($outlet, 404);

        $user = $request->user();
        if ($user?->role === 'salesman') {
            $salesman = AppRecord::query()->where('collection', 'app_salesmen')->get()->pluck('payload')
                ->first(fn ($row) => ($row['username'] ?? null) === $user->username && ($row['active'] ?? false));
            abort_unless($salesman && ($outlet->payload['salesmanId'] ?? null) === $salesman['id'], 403);
        }

        foreach (['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'] as $ext => $mime) {
            $path = 'outlet-photos/'.$id.'.'.$ext;
            if (Storage::disk('local')->exists($path)) {
                return response()->file(Storage::disk('local')->path($path), [
                    'Content-Type' => $mime,
                    'Cache-Control' => 'private, max-age=3600',
                    'X-Content-Type-Options' => 'nosniff',
                ]);
            }
        }
        abort(404);
    }
}
