<?php

use Illuminate\Support\Facades\Route;

$page = fn () => response()->view('app')->header('Permissions-Policy', 'geolocation=(self)');
Route::get('/', $page)->name('dashboard');
Route::get('/login', $page)->name('login');
Route::get('/master/produk', $page)->name('master.products.index');
Route::get('/master/salesman', $page)->name('master.salesmen.index');
Route::get('/master/wilayah', $page)->name('master.territories.index');
Route::get('/master/pengguna', $page)->name('master.users.index');
Route::get('/outlet', $page)->name('outlets.index');
Route::get('/outlet/baru', $page)->name('outlets.create');
Route::get('/outlet/{outlet}/edit', $page)->where('outlet', '[A-Za-z0-9._-]+')->name('outlets.edit');
Route::get('/outlet/{outlet}', $page)->where('outlet', '[A-Za-z0-9._-]+')->name('outlets.show');
Route::get('/inventory/stok-gudang', $page)->name('inventory.warehouse');
Route::get('/inventory/penerimaan', $page)->name('inventory.receipts');
Route::get('/inventory/permintaan', $page)->name('inventory.requests');
Route::get('/inventory/pengeluaran', $page)->name('inventory.issues');
Route::get('/inventory/pengembalian', $page)->name('inventory.returns');
Route::get('/inventory/movement', $page)->name('inventory.movements');
Route::get('/inventory/stok-saya', $page)->name('inventory.salesman');
Route::get('/penjualan', $page)->name('sales.index');
Route::get('/penjualan/baru', $page)->name('sales.create');
Route::get('/pembayaran', $page)->name('payments.index');
Route::get('/piutang', $page)->name('receivables.index');
Route::get('/setoran', $page)->name('deposits.index');
Route::get('/rekonsiliasi', $page)->name('reconciliation.index');
Route::get('/closing', $page)->name('closing.index');
Route::get('/finance-closing', $page)->name('closing.finance');
Route::get('/aktivitas', $page)->name('activities.index');
Route::get('/kunjungan', $page)->name('visits.index');
Route::get('/kunjungan/baru', $page)->name('visits.create');
Route::get('/gps', $page)->name('gps.index');
Route::get('/target', $page)->name('targets.index');
Route::get('/laporan', $page)->name('reports.index');
Route::get('/audit', $page)->name('audit.index');
Route::get('/pengaturan', $page)->name('settings.index');
Route::get('/notifikasi', $page)->name('notifications.index');
