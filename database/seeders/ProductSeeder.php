<?php

namespace Database\Seeders;

use App\Models\AppRecord;
use Illuminate\Database\Seeder;

class ProductSeeder extends Seeder
{
    public function run(): void
    {
        // Setiap ukuran batang adalah produk tersendiri agar stok dan harga tidak bercampur.
        // Harga 16 batang untuk seri filter tidak dirinci di gambar: gunakan titik tengah rentang sementara.
        // Harga per slop mengikuti konversi bawaan sistem: 10 bungkus per slop.
        $products = [
            ['SGR', 'Sugar Grape', 'Sugar Series - Edisi Rasa, aroma anggur dominan', [12 => 11000]],
            ['SGT', 'Sugar Green Tea', 'Sugar Series - Edisi Rasa, teh hijau dominan', [12 => 11000]],
            ['SOR', 'Sugar Orange', 'Sugar Series - Edisi Rasa, mangga dan jeruk tropis dominan', [12 => 11000]],
            ['TST', 'Tea Stick', 'Rokok kretek SKT - rasa dan aroma teh tubruk', [12 => 11000]],
            ['CKT', 'Coklat', 'Rokok kretek SKT - rasa cokelat asli dan tembakau', [12 => 11000]],
            ['NWO', 'Nuswantoro Orange', 'Rokok kretek SKT - rasa original sedang dan cengkeh Nusantara', [12 => 11000]],
            ['NWP', 'Nuswantoro Putih', 'Rokok kretek SKT - kemasan putih', [16 => 12000]],
            ['AMP', 'Ampuh', 'Rokok kretek Extra Long Cerutu Coklat - rasa kopi khas', [12 => 12000]],
            ['SUK', 'Suka', 'Rokok kretek SKT - tembakau original dan cengkeh Nusantara', [16 => 12000]],
            ['SBB', 'Suka Bungsu Black', 'Rokok kretek SKT - lembut aroma dan tarikan ringan', [12 => 11000, 16 => 12000]],
            ['SBC', 'Suka Bungsu Coklat', 'Rokok kretek SKT - campuran rempah dan cengkeh Nusantara', [12 => 11000, 16 => 12000]],
            ['SEX', 'Suka EXC', 'Rokok kretek SKT - aroma wangi rempah pilihan', [12 => 11000]],
            ['BNA', 'Bungsu Natural', 'Rokok kretek SKT - kemasan hijau isi 12 dan 16 batang', [12 => 12000, 16 => 14000]],
            ['BFI', 'Bungsu Filter', 'Rokok filter SKM - Extra Clove Filter Choice', [12 => 17000, 16 => 22000, 20 => 27000]],
            ['BBO', 'Bungsu Bold', 'Rokok filter SKM - seri PS. Bungsu Bold', [12 => 17000, 16 => 22000, 20 => 27000]],
            ['RBU', 'Red Bungsu', 'Rokok filter SKM - Extra Clove Filter Choice', [12 => 17000, 16 => 22000, 20 => 27000]],
            ['BNE', 'Bungsu Neutral', 'Rokok filter SKM - pilihan isi 12, 16, dan 20 batang', [12 => 18000, 16 => 23000, 20 => 28000]],
        ];

        $existingProducts = AppRecord::withTrashed()->where('collection', 'app_products')->get()
            ->map(fn (AppRecord $record) => $record->payload)->all();
        $normalizeName = static fn (string $value): string => preg_replace(
            '/[^A-Z0-9]/', '', strtoupper(preg_replace('/\b\d+\s*(batang|btg)\b/i', '', $value)),
        );
        $now = now()->toISOString();

        foreach ($products as [$code, $name, $description, $prices]) {
            foreach ($prices as $sticks => $pricePerPack) {
                $sku = "PS-{$code}-{$sticks}";
                $productName = $normalizeName('PS. '.$name);
                $alreadyExists = collect($existingProducts)->contains(static function (array $existing) use ($sku, $sticks, $productName, $normalizeName): bool {
                    return ($existing['sku'] ?? null) === $sku
                        || ((int) ($existing['basePerPack'] ?? 0) === $sticks
                            && $normalizeName(($existing['brand'] ?? '').' '.($existing['variant'] ?? '')) === $productName);
                });
                if ($alreadyExists) continue;

                $payload = [
                    'id' => 'PRD-'.$sku,
                    'createdAt' => $now,
                    'deletedAt' => null,
                    'sku' => $sku,
                    'brand' => 'PS.',
                    'variant' => "{$name} {$sticks} Batang",
                    'description' => $description,
                    'pricePerPack' => $pricePerPack,
                    'pricePerSlop' => $pricePerPack * 10,
                    'baseUnit' => 'batang',
                    'basePerPack' => $sticks,
                    'packPerSlop' => 10,
                    'active' => true,
                ];
                AppRecord::create([
                    'collection' => 'app_products',
                    'record_id' => 'PRD-'.$sku,
                    'payload' => $payload,
                ]);
                $existingProducts[] = $payload;
            }
        }
    }
}
