<?php

namespace App\Http\Controllers;

use App\Models\AppRecord;
use App\Models\User;
use App\Support\FrontendPassword;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AccountController extends Controller
{
    public function save(Request $request): JsonResponse
    {
        abort_unless(in_array($request->user()?->role, ['superadmin', 'admin'], true), 403);
        $input = $request->validate([
            'id' => ['nullable', 'string'],
            'name' => ['required', 'string', 'min:3', 'max:120'],
            'username' => ['required', 'string', 'regex:/^[a-z0-9._]{4,20}$/'],
            'role' => ['required', Rule::in(['admin', 'warehouse', 'finance', 'supervisor', 'salesman'])],
            'phone' => ['required', 'string', 'max:30'],
            'password' => ['nullable', 'string', 'min:6'],
            'active' => ['required', 'boolean'],
            'address' => ['required_if:role,salesman', 'nullable', 'string', 'min:8'],
            'territoryId' => ['required_if:role,salesman', 'nullable', 'string'],
            'dailyTargetSlop' => ['required_if:role,salesman', 'nullable', 'integer', 'between:1,10000'],
        ]);

        $result = DB::transaction(function () use ($request, $input): array {
            $record = isset($input['id'])
                ? AppRecord::query()->where('collection', 'app_users')->where('record_id', $input['id'])->lockForUpdate()->first()
                : null;
            if (isset($input['id']) && ! $record) throw ValidationException::withMessages(['id' => 'Pengguna tidak ditemukan.']);
            $old = $record?->payload;
            if (($old['role'] ?? null) === 'superadmin') abort(403, 'Akun Super Admin tidak dapat diubah dari menu ini.');
            if ($request->user()?->username === ($old['username'] ?? null) && $input['role'] !== ($old['role'] ?? null)) {
                throw ValidationException::withMessages(['role' => 'Role akun sendiri tidak dapat diubah.']);
            }
            if ($old && (($old['role'] === 'salesman') !== ($input['role'] === 'salesman'))) {
                throw ValidationException::withMessages(['role' => 'Perubahan dari atau ke role Salesman tidak tersedia. Buat akun baru melalui pilihan Salesman.']);
            }
            if (! $old && empty($input['password'])) throw ValidationException::withMessages(['password' => 'Password awal wajib diisi.']);
            if ($input['role'] === 'salesman') {
                $territory = AppRecord::query()->where('collection', 'app_territories')->where('record_id', $input['territoryId'])->first();
                if (! $territory) throw ValidationException::withMessages(['territoryId' => 'Wilayah penjualan tidak ditemukan.']);
            }
            $duplicate = User::query()->where('username', $input['username'])
                ->when($old, fn ($query) => $query->where('username', '!=', $old['username']))->exists();
            if ($duplicate) throw ValidationException::withMessages(['username' => 'Username sudah digunakan.']);

            $authUser = $old ? User::query()->where('username', $old['username'])->first() : null;
            $authUser ??= new User();
            $authUser->fill([
                'name' => trim($input['name']), 'username' => $input['username'],
                'email' => $input['username'].'@pulungsejagat.test', 'role' => $input['role'],
                'phone' => trim($input['phone']), 'active' => $input['active'],
            ]);
            if (! empty($input['password'])) $authUser->password = Hash::make($input['password']);
            $authUser->save();

            $now = now()->toISOString();
            $record ??= new AppRecord(['collection' => 'app_users', 'record_id' => 'USR-'.Str::upper(Str::ulid())]);
            $payload = array_merge($old ?? [], [
                'id' => $record->record_id, 'createdAt' => $old['createdAt'] ?? $now, 'deletedAt' => null,
                'name' => trim($input['name']), 'username' => $input['username'], 'role' => $input['role'],
                'phone' => trim($input['phone']), 'active' => $input['active'],
            ]);
            if (! empty($input['password'])) $payload['passwordHash'] = FrontendPassword::hash($input['password']);
            $record->payload = $payload;
            $record->save();

            $salesmanPayload = null;
            if ($input['role'] === 'salesman') {
                $salesman = AppRecord::query()->where('collection', 'app_salesmen')->get()
                    ->first(fn (AppRecord $row) => ($row->payload['userId'] ?? null) === $record->record_id);
                $salesman ??= new AppRecord(['collection' => 'app_salesmen', 'record_id' => 'SLS-'.Str::upper(Str::ulid())]);
                $salesmanPayload = array_merge($salesman->exists ? $salesman->payload : [], [
                    'id' => $salesman->record_id, 'createdAt' => $salesman->payload['createdAt'] ?? $now, 'deletedAt' => null,
                    'userId' => $record->record_id, 'name' => trim($input['name']), 'username' => $input['username'],
                    'phone' => trim($input['phone']), 'address' => trim($input['address']),
                    'territoryId' => $input['territoryId'], 'dailyTargetSlop' => (int) $input['dailyTargetSlop'],
                    'active' => $input['active'],
                ]);
                $salesman->payload = $salesmanPayload;
                $salesman->save();
            }

            return ['user' => $payload, 'salesman' => $salesmanPayload];
        });

        return response()->json(['data' => $result]);
    }

    public function status(Request $request, string $id): JsonResponse
    {
        abort_unless(in_array($request->user()?->role, ['superadmin', 'admin'], true), 403);
        $result = DB::transaction(function () use ($request, $id): array {
            $record = AppRecord::query()->where('collection', 'app_users')->where('record_id', $id)->lockForUpdate()->firstOrFail();
            $payload = $record->payload;
            abort_if($payload['role'] === 'superadmin', 403);
            $active = ! (bool) $payload['active'];
            User::query()->where('username', $payload['username'])->update(['active' => $active]);
            $payload['active'] = $active;
            $record->update(['payload' => $payload]);
            $salesmanPayload = null;
            if ($payload['role'] === 'salesman') {
                $salesman = AppRecord::query()->where('collection', 'app_salesmen')->get()
                    ->first(fn (AppRecord $row) => ($row->payload['userId'] ?? null) === $id);
                if ($salesman) {
                    $salesmanPayload = $salesman->payload;
                    $salesmanPayload['active'] = $active;
                    $salesman->update(['payload' => $salesmanPayload]);
                }
            }

            return ['user' => $payload, 'salesman' => $salesmanPayload];
        });

        if ($request->user()?->username === $result['user']['username'] && ! $result['user']['active']) {
            auth()->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->json(['data' => $result]);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        abort_unless(in_array($request->user()?->role, ['superadmin', 'admin'], true), 403);

        $result = DB::transaction(function () use ($id): array {
            $record = AppRecord::query()->where('collection', 'app_users')->where('record_id', $id)->lockForUpdate()->firstOrFail();
            $payload = $record->payload;
            abort_if(($payload['role'] ?? null) === 'superadmin', 403, 'Akun Super Admin tidak dapat dihapus.');

            $now = now();
            $username = $payload['username'];
            $authUser = User::query()->where('username', $username)->lockForUpdate()->first();
            if ($authUser) {
                DB::table('sessions')->where('user_id', $authUser->id)->delete();
                $authUser->delete();
            }

            $payload['active'] = false;
            $payload['deletedAt'] = $now->toISOString();
            $record->update(['payload' => $payload, 'deleted_at' => $now]);

            $salesmanId = null;
            if (($payload['role'] ?? null) === 'salesman') {
                $salesman = AppRecord::query()->where('collection', 'app_salesmen')->get()
                    ->first(fn (AppRecord $row) => ($row->payload['userId'] ?? null) === $id);
                if ($salesman) {
                    $salesmanPayload = $salesman->payload;
                    $salesmanPayload['active'] = false;
                    $salesmanPayload['deletedAt'] = $now->toISOString();
                    $salesman->update(['payload' => $salesmanPayload, 'deleted_at' => $now]);
                    $salesmanId = $salesman->record_id;
                }
            }

            return ['userId' => $id, 'salesmanId' => $salesmanId, 'username' => $username];
        });

        if ($request->user()?->username === $result['username']) {
            auth()->logout();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return response()->json(['data' => $result]);
    }
}
