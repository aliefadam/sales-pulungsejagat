<!doctype html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <meta name="app-debug" content="{{ config('app.debug') ? 'true' : 'false' }}">
    @unless(app()->environment('production'))
        <script id="seed-accounts" type="application/json">@json(config('demo_accounts'))</script>
    @endunless
    <title>Pulung Sejagat</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="https://cdn-uicons.flaticon.com/uicons-regular-rounded/css/uicons-regular-rounded.css">
    @viteReactRefresh
    @vite(['resources/js/main.tsx', 'resources/js/index.css'])
</head>
<body class="bg-slate-50"><div id="root"></div></body>
</html>
