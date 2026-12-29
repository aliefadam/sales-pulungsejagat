<?php

namespace App\Support;

class FrontendPassword
{
    /** Matches hashPassword in resources/js/lib/utils.ts. */
    public static function hash(string $password): string
    {
        $h1 = 0xdeadbeef;
        $h2 = 0x41c6ce57;
        foreach (str_split('mahkota-demo::'.$password) as $char) {
            $code = ord($char);
            $h1 = self::imul($h1 ^ $code, 2654435761);
            $h2 = self::imul($h2 ^ $code, 1597334677);
        }
        $h1 = (self::imul($h1 ^ ($h1 >> 16), 2246822507) ^ self::imul($h2 ^ ($h2 >> 13), 3266489909)) & 0xffffffff;
        $h2 = (self::imul($h2 ^ ($h2 >> 16), 2246822507) ^ self::imul($h1 ^ ($h1 >> 13), 3266489909)) & 0xffffffff;

        return sprintf('sim$%08x%08x', $h2, $h1);
    }

    private static function imul(int $a, int $b): int
    {
        $low = ($a & 0xffff) * ($b & 0xffff);
        $cross = ((($a >> 16) & 0xffff) * ($b & 0xffff) + ($a & 0xffff) * (($b >> 16) & 0xffff)) & 0xffff;

        return ($low + ($cross << 16)) & 0xffffffff;
    }
}
