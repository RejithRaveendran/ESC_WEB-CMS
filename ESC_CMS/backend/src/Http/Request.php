<?php
declare(strict_types=1);

namespace Cms\Http;

final class Request
{
    public string $method;
    public string $path;
    public array $query;
    /** Route parameters, e.g. {id}. */
    public array $params = [];
    private ?array $json = null;

    public function __construct(string $basePath = '/api')
    {
        $this->method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
        $uri = rawurldecode(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/');
        if (str_starts_with($uri, $basePath)) $uri = substr($uri, strlen($basePath));
        $this->path = '/' . trim($uri, '/');
        $this->query = $_GET;
    }

    public function header(string $name): ?string
    {
        return $_SERVER['HTTP_' . strtoupper(str_replace('-', '_', $name))] ?? null;
    }

    /** The JSON request body as an array (max 2 MB). */
    public function json(): array
    {
        if ($this->json === null) {
            $raw = file_get_contents('php://input') ?: '';
            if (strlen($raw) > 2_000_000) throw new HttpError(413, 'Request too large');
            $data = $raw === '' ? [] : json_decode($raw, true);
            if (!is_array($data)) throw new HttpError(400, 'Invalid JSON body');
            $this->json = $data;
        }
        return $this->json;
    }

    public function ip(): string
    {
        return $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0';
    }

    public function param(string $name): string
    {
        return $this->params[$name] ?? '';
    }

    public function intParam(string $name): int
    {
        return (int)$this->param($name);
    }
}
