<!doctype html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <meta name="theme-color" content="#ffffff">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="default">
    <meta name="apple-mobile-web-app-title" content="Pulung Sejagat">
    <link rel="manifest" href="/manifest.webmanifest">
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
    <link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <meta name="app-debug" content="{{ app()->environment('local') && config('app.debug') ? 'true' : 'false' }}">
    @unless(app()->environment('production'))
        <script id="seed-accounts" type="application/json">@json(config('demo_accounts'))</script>
    @endunless
    <title>Pulung Sejagat</title>
    <script>
        try {
            const accent = localStorage.getItem('pulung-accent-color');
            if (['#166534', '#047857', '#1b3361', '#0f766e', '#6d28d9', '#b91c1c', '#92400e'].includes(accent)) {
                document.documentElement.style.setProperty('--accent-base', accent);
            }
        } catch (_) { /* Storage may be unavailable. */ }
        if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true) {
            document.documentElement.classList.add('pwa-standalone');
        }
    </script>
    <style>
        #startup-splash { display: none; min-height: 100vh; min-height: 100dvh; flex-direction: column; align-items: center; justify-content: center; gap: 18px; background: #fff; color: #0f172a; font-family: "Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; text-align: center; }
        .pwa-standalone #startup-splash { display: flex; }
        #startup-splash .splash-icon { display: block; width: 88px; height: 88px; border-radius: 22px; box-shadow: 0 12px 36px rgba(0,0,0,.2); }
        #startup-splash strong { font-size: 20px; font-weight: 800; letter-spacing: -.02em; }
        #startup-splash p { margin: -12px 0 0; color: #64748b; font-size: 12px; font-weight: 500; letter-spacing: .1em; text-transform: uppercase; }
        #startup-splash .splash-spinner { width: 24px; height: 24px; margin-top: 28px; border: 2px solid #e2e8f0; border-top-color: var(--accent-base, #166534); border-radius: 50%; animation: splash-spin .8s linear infinite; }
        @keyframes splash-spin { to { transform: rotate(360deg); } }
        @media (prefers-reduced-motion: reduce) { #startup-splash .splash-spinner { animation: none; } }
    </style>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdn-uicons.flaticon.com/uicons-regular-rounded/css/uicons-regular-rounded.css">
    @viteReactRefresh
    @vite(['resources/js/main.tsx', 'resources/js/index.css'])
</head>
<body class="bg-slate-50"><div id="root"><div id="startup-splash" role="status" aria-label="Memuat Pulung Sejagat"><img class="splash-icon" src="/icons/icon-192.png" alt=""><strong>Pulung Sejagat</strong><p>Sales &amp; Inventory</p><span class="splash-spinner" aria-hidden="true"></span></div></div></body>
</html>
