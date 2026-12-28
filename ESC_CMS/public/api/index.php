<?php
declare(strict_types=1);

// API front controller. Every /api/* request is rewritten here (see ../.htaccess).
// The backend folder lives next to public/ locally, and outside public_html on BigRock.
$backend = is_dir(__DIR__ . '/../../backend') ? __DIR__ . '/../../backend' : dirname(__DIR__, 2) . '/esc_cms_backend';
$config = require $backend . '/bootstrap.php';

(new Cms\Core\Kernel($config))->handle(new Cms\Http\Request('/api'));
