<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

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
        auth()->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();
        return response()->noContent();
    }
}
