<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\RecordController;
use App\Http\Controllers\StockIssueController;
use App\Http\Controllers\FinanceHandoverController;
use App\Http\Controllers\SalesClosingController;
use App\Http\Controllers\TransactionCleanupController;
use App\Http\Controllers\SaleController;
use App\Http\Controllers\VisitPhotoController;
use App\Http\Controllers\OutletPhotoController;
use App\Http\Controllers\VisitController;
use App\Http\Controllers\AccountController;
use App\Http\Controllers\LocationSearchController;
use Illuminate\Support\Facades\Route;
use Illuminate\Http\Request;

Route::get('/auth/csrf', fn (Request $request) => response()->json(['token' => $request->session()->token()])->header('Cache-Control', 'no-store'))
    ->middleware('web')->name('api.auth.csrf');
Route::post('/auth/login', [AuthController::class, 'login'])->middleware('web')->name('api.auth.login');
Route::post('/auth/logout', [AuthController::class, 'logout'])->middleware('web')->name('api.auth.logout');
Route::middleware(['web', 'auth'])->group(function () {
    Route::get('/data', [RecordController::class, 'index'])->name('api.records.index');
    Route::post('/accounts', [AccountController::class, 'save'])->name('api.accounts.save');
    Route::patch('/accounts/{id}/status', [AccountController::class, 'status'])->where('id', '[A-Za-z0-9._-]+')->name('api.accounts.status');
    Route::delete('/accounts/{id}', [AccountController::class, 'destroy'])->where('id', '[A-Za-z0-9._-]+')->name('api.accounts.destroy');
    Route::get('/auth/user', [AuthController::class, 'user'])->name('api.auth.user');
    Route::post('/auth/change-password', [AuthController::class, 'changePassword'])->name('api.auth.change-password');
    Route::get('/locations/search', LocationSearchController::class)->name('api.locations.search');
    Route::post('/data/{collection}', [RecordController::class, 'store'])->where('collection', '[a-z_]+')->name('api.records.store');
    Route::post('/stock-issues', [StockIssueController::class, 'store'])->name('api.stock-issues.store');
    Route::post('/sales', [SaleController::class, 'store'])->name('api.sales.store');
    Route::post('/visit-photos', [VisitPhotoController::class, 'store'])->name('api.visit-photos.store');
    Route::post('/outlet-photos', [OutletPhotoController::class, 'store'])->name('api.outlet-photos.store');
    Route::post('/visits', [VisitController::class, 'store'])->name('api.visits.store');
    Route::get('/visit-photos/{id}', [VisitPhotoController::class, 'show'])->where('id', '[A-Za-z0-9]+')->name('api.visit-photos.show');
    Route::get('/outlet-photos/{id}', [OutletPhotoController::class, 'show'])->where('id', '[A-Za-z0-9]+')->name('api.outlet-photos.show');
    Route::post('/finance-handovers', [FinanceHandoverController::class, 'store'])->name('api.finance-handovers.store');
    Route::post('/sales-closing', [SalesClosingController::class, 'store'])->name('api.sales-closing.store');
    Route::delete('/transactions', [TransactionCleanupController::class, 'destroy'])->name('api.transactions.destroy');
    Route::delete('/data/{collection}/{id}', [RecordController::class, 'destroy'])->where(['collection' => '[a-z_]+', 'id' => '[A-Za-z0-9._-]+'])->name('api.records.destroy');
});
