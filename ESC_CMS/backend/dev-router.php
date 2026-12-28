<?php
// Router for PHP's built-in development server only (not used on BigRock):
//   php -S localhost:8080 -t public backend/dev-router.php
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/';
$public = dirname(__DIR__) . '/public';

if (str_starts_with($path, '/api/') || $path === '/api') {
    require $public . '/api/index.php';
    return true;
}
if ($path !== '/' && is_file($public . $path)) {
    if (str_starts_with($path, '/uploads/')) header('Access-Control-Allow-Origin: *');
    return false; // let the built-in server send the static file
}
if (is_file($public . '/index.html')) {
    header('Content-Type: text/html; charset=utf-8');
    readfile($public . '/index.html');
    return true;
}
echo 'Admin UI not built yet. Run "npm run dev" in the admin folder and open http://localhost:5174';
return true;
