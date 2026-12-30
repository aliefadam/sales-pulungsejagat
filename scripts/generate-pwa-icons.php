<?php

declare(strict_types=1);

// Rebuild install icons from the emblem at the top of the sidebar logo.
$sourcePath = __DIR__.'/../public/images/logo.jpeg';
$outputDir = __DIR__.'/../public/icons';
$source = imagecreatefromjpeg($sourcePath);

if ($source === false) {
    throw new RuntimeException('Logo tidak dapat dibaca: '.$sourcePath);
}

if (! is_dir($outputDir) && ! mkdir($outputDir, 0755, true) && ! is_dir($outputDir)) {
    throw new RuntimeException('Folder ikon tidak dapat dibuat: '.$outputDir);
}

$sourceWidth = imagesx($source);
$sourceHeight = imagesy($source);
$cropSize = min($sourceWidth, (int) round($sourceHeight * 0.60));
$sourceX = (int) floor(($sourceWidth - $cropSize) / 2);

foreach ([192 => 'icon-192.png', 512 => 'icon-512.png', 180 => 'apple-touch-icon.png'] as $size => $file) {
    $icon = imagecreatetruecolor($size, $size);
    imagecopyresampled($icon, $source, 0, 0, $sourceX, 0, $size, $size, $cropSize, $cropSize);
    imagepng($icon, $outputDir.'/'.$file);
    imagedestroy($icon);
}

// Keep the emblem within the maskable safe area used by Android launchers.
$size = 512;
$maskable = imagecreatetruecolor($size, $size);
$navy = imagecolorallocate($maskable, 11, 22, 48);
imagefill($maskable, 0, 0, $navy);
$inset = 72;
imagecopyresampled($maskable, $source, $inset, $inset, $sourceX, 0, $size - 2 * $inset, $size - 2 * $inset, $cropSize, $cropSize);
imagepng($maskable, $outputDir.'/icon-maskable-512.png');
imagedestroy($maskable);
imagedestroy($source);
