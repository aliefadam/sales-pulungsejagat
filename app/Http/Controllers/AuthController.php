<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Models\AppRecord;
use App\Support\FrontendPassword;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class AuthController extends Controller
{
    public function user(Request $request): mixed { return $request->user(); }

    public function login(Request $request): mixed
    {
        $credentials = $request->validate(['username' => ['required', 'string'], 'password' => ['required', 'string']]);
        $user = User::where('username', $credentials['username'])->where('active', true)->first();
        abort_unless($user && Hash::check($credentials['password'], $user->password), 422, 'Username atau password salah.');
        $request->session()->regenerate();
        auth()->login($user);
        return $user;
    }

    public function logout(Request $request): \Illuminate\Http\Response
    {
        // Logout must not load the user from the database: the session alone is enough.
        Cookie::queue(Cookie::forget(auth()->guard()->getRecallerName(), config('session.path'), config('session.domain')));
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        auth()->guard()->forgetUser();
        return response()->noContent();
    }

    public function changePassword(Request $request): \Illuminate\Http\Response
    {
        $input = $request->validate([
            'currentPassword' => ['required', 'string'],
            'newPassword' => ['required', 'string', 'min:8', 'confirmed', 'different:currentPassword'],
        ]);

        if (! Hash::check($input['currentPassword'], $request->user()->password)) {
            throw ValidationException::withMessages(['currentPassword' => 'Password saat ini tidak sesuai.']);
        }

        DB::transaction(function () use ($request, $input): void {
            $user = User::query()->whereKey($request->user()->id)->lockForUpdate()->firstOrFail();
            $record = AppRecord::query()->where('collection', 'app_users')->get()
                ->first(fn (AppRecord $row) => ($row->payload['username'] ?? null) === $user->username);
            abort_unless($record, 409, 'Data akun tidak ditemukan. Hubungi Admin.');

            $user->password = Hash::make($input['newPassword']);
            $user->save();
            $payload = $record->payload;
            $payload['passwordHash'] = FrontendPassword::hash($input['newPassword']);
            $record->update(['payload' => $payload]);
        });

        auth()->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }
}
