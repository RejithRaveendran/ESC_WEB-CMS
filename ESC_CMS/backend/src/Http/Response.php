<?php
declare(strict_types=1);

namespace Cms\Http;

final class Response
{
    public static function json(mixed $data, int $status = 200): void
    {
        http_response_code($status);
        header('Content-Type: application/json; charset=utf-8');
        header('Cache-Control: no-store');
        echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    public static function raw(string $body, string $contentType, int $status = 200, string $cache = 'no-cache'): void
    {
        http_response_code($status);
        header('Content-Type: ' . $contentType);
        header('Cache-Control: ' . $cache);
        echo $body;
    }
}
