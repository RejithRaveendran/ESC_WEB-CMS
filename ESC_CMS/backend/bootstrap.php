<?php
declare(strict_types=1);

// PSR-4 autoloading: class Cms\Foo\Bar lives in src/Foo/Bar.php.
spl_autoload_register(function (string $class): void {
    if (!str_starts_with($class, 'Cms\\')) return;
    $file = __DIR__ . '/src/' . str_replace('\\', '/', substr($class, 4)) . '.php';
    if (is_file($file)) require $file;
});

date_default_timezone_set('UTC');

return require __DIR__ . '/config.php';
