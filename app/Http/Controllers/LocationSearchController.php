<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

class LocationSearchController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        abort_unless(in_array($request->user()?->role, ['salesman', 'admin', 'superadmin'], true), 403);
        $input = $request->validate(['q' => ['required', 'string', 'min:3', 'max:120']]);
        $query = trim($input['q']);
        if (mb_strlen($query) < 3) {
            return response()->json(['message' => 'Ketik minimal 3 karakter untuk mencari lokasi.'], 422);
        }

        $key = 'outlet-location-search:'.sha1(mb_strtolower($query));
        if (($cached = Cache::get($key)) !== null) {
            return response()->json(['data' => $cached]);
        }

        $lock = Cache::lock('outlet-location-search-request', 12);
        if (! $lock->get()) {
            return response()->json(['message' => 'Pencarian sedang digunakan. Coba lagi sebentar.'], 429, ['Retry-After' => '2']);
        }

        try {
            if (($cached = Cache::get($key)) !== null) {
                return response()->json(['data' => $cached]);
            }
            $last = (float) Cache::get('outlet-location-search-last', 0);
            if (microtime(true) - $last < 1) {
                return response()->json(['message' => 'Tunggu sebentar sebelum mencari lokasi lagi.'], 429, ['Retry-After' => '1']);
            }
            Cache::put('outlet-location-search-last', microtime(true), now()->addMinutes(2));

            $response = Http::withHeaders([
                'User-Agent' => 'PulungSejagat/1.0 ('.config('app.url').')',
                'Accept-Language' => 'id',
            ])->timeout(10)->get(rtrim(config('services.geocoding.url'), '/').'/api', [
                'q' => $query,
                'countrycode' => 'ID',
                'lang' => 'id',
                'limit' => 5,
            ]);
            if (! $response->successful() || ! is_array($response->json('features'))) {
                return response()->json(['message' => 'Layanan pencarian lokasi belum tersedia. Coba lagi nanti.'], 502);
            }

            $results = collect($response->json('features'))->filter(fn ($place) => is_array($place)
                && is_numeric(data_get($place, 'geometry.coordinates.0'))
                && is_numeric(data_get($place, 'geometry.coordinates.1'))
                && (is_string(data_get($place, 'properties.name'))
                    || is_string(data_get($place, 'properties.street'))
                    || is_string(data_get($place, 'properties.city'))))
                ->map(function ($place) {
                    $properties = $place['properties'];
                    $parts = array_filter(array_map(
                        fn ($key) => $properties[$key] ?? null,
                        ['name', 'housenumber', 'street', 'district', 'city', 'county', 'state']
                    ), fn ($part) => is_string($part) && trim($part) !== '');

                    return [
                        'id' => (string) (($properties['osm_type'] ?? '').'-'.($properties['osm_id'] ?? sha1(json_encode($place)))),
                        'label' => implode(', ', array_unique($parts)),
                        'lat' => (float) $place['geometry']['coordinates'][1],
                        'lng' => (float) $place['geometry']['coordinates'][0],
                    ];
                })
                ->filter(fn ($place) => abs($place['lat']) <= 90 && abs($place['lng']) <= 180)
                ->values()->all();

            Cache::put($key, $results, now()->addDays(7));

            return response()->json(['data' => $results]);
        } catch (\Throwable $error) {
            report($error);
            return response()->json(['message' => 'Layanan pencarian lokasi belum tersedia. Coba lagi nanti.'], 502);
        } finally {
            $lock->release();
        }
    }
}
