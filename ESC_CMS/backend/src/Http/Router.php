<?php
declare(strict_types=1);

namespace Cms\Http;

/** Minimal method + path router. Patterns use {name} placeholders. */
final class Router
{
    private array $routes = [];

    public function get(string $pattern, callable $handler): void { $this->add('GET', $pattern, $handler); }
    public function post(string $pattern, callable $handler): void { $this->add('POST', $pattern, $handler); }
    public function put(string $pattern, callable $handler): void { $this->add('PUT', $pattern, $handler); }
    public function delete(string $pattern, callable $handler): void { $this->add('DELETE', $pattern, $handler); }

    public function add(string $method, string $pattern, callable $handler): void
    {
        $regex = '#^' . preg_replace('#\{(\w+)\}#', '(?P<$1>[^/]+)', $pattern) . '$#';
        $this->routes[] = [$method, $regex, $handler];
    }

    /** Runs the matching handler; returns its result (null = the handler sent the response itself). */
    public function dispatch(Request $req): mixed
    {
        $pathMatched = false;
        foreach ($this->routes as [$method, $regex, $handler]) {
            if (!preg_match($regex, $req->path, $m)) continue;
            $pathMatched = true;
            if ($method !== $req->method) continue;
            $req->params = array_filter($m, 'is_string', ARRAY_FILTER_USE_KEY);
            return $handler($req);
        }
        throw new HttpError($pathMatched ? 405 : 404, $pathMatched ? 'Method not allowed' : 'Not found');
    }
}
