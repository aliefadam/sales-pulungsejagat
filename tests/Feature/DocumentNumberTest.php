<?php

namespace Tests\Feature;

use App\Models\AppRecord;
use App\Support\DocumentNumber;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class DocumentNumberTest extends TestCase
{
    use RefreshDatabase;

    public function test_numbers_increment_per_prefix_and_date_and_skip_existing_numeric_numbers(): void
    {
        AppRecord::create(['collection' => 'app_sales', 'record_id' => 'OLD-RANDOM', 'payload' => ['id' => 'OLD-RANDOM', 'no' => 'INV-20261224-TWFBVG']]);
        AppRecord::create(['collection' => 'app_sales', 'record_id' => 'OLD-NUMERIC', 'payload' => ['id' => 'OLD-NUMERIC', 'no' => 'INV-20261224-0007']]);

        $numbers = DB::transaction(fn () => [
            DocumentNumber::next('INV', '2026-12-24'),
            DocumentNumber::next('INV', '2026-12-24'),
            DocumentNumber::next('PAY', '2026-12-24'),
            DocumentNumber::next('INV', '2026-12-25'),
        ]);

        $this->assertSame(['INV-20261224-0008', 'INV-20261224-0009', 'PAY-20261224-0001', 'INV-20261225-0001'], $numbers);
    }
}
