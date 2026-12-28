<?php

namespace App\Support;

use App\Models\AppRecord;
use Illuminate\Support\Facades\DB;

class DocumentNumber
{
    /** Call inside the transaction that writes the document. */
    public static function next(string $prefix, string $date): string
    {
        $base = $prefix.'-'.str_replace('-', '', $date).'-';
        DB::table('document_sequences')->insertOrIgnore([
            'prefix' => $prefix,
            'document_date' => $date,
            'last_number' => 0,
        ]);
        $sequence = DB::table('document_sequences')
            ->where('prefix', $prefix)
            ->where('document_date', $date)
            ->lockForUpdate()
            ->first();

        // Includes numbers written by older client workflows, but ignores old random suffixes.
        $existingMax = AppRecord::query()->where('payload->no', 'like', $base.'%')
            ->get()->pluck('payload')->reduce(function (int $max, array $payload) use ($base): int {
                $no = (string) ($payload['no'] ?? '');
                $suffix = substr($no, strlen($base));
                return ctype_digit($suffix) ? max($max, (int) $suffix) : $max;
            }, 0);

        $next = max((int) $sequence->last_number, $existingMax) + 1;
        DB::table('document_sequences')->where('id', $sequence->id)->update(['last_number' => $next]);

        return $base.str_pad((string) $next, 4, '0', STR_PAD_LEFT);
    }
}
