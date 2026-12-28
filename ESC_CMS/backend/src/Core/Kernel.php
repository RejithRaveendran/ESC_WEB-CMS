<?php
declare(strict_types=1);

namespace Cms\Core;

use Cms\Http\HttpError;
use Cms\Http\Request;
use Cms\Http\Response;
use Cms\Http\Router;
use Cms\Routes;
use Cms\Support\Services;

/** Handles one API request: security headers, CORS, session, CSRF, routing and errors. */
final class Kernel
{
    public function __construct(private array $config)
    {
    }

    public function handle(Request $req): void
    {
        $production = $this->config['env'] === 'production';
        ini_set('display_errors', $production ? '0' : '1');
        error_reporting(E_ALL);

        header('X-Content-Type-Options: nosniff');
        header('Referrer-Policy: same-origin');
        header('X-Frame-Options: DENY');

        $isPublic = str_starts_with($req->path, '/public/');
        if ($isPublic && $this->cors($req)) return;

        try {
            $services = new Services($this->config);
            // Public endpoints are cookie-less, except draft previews by signed-in editors.
            if (!$isPublic || !empty($req->query['preview'])) {
                $services->auth->startSession();
                if ($req->path !== '/auth/login') $services->auth->checkCsrf($req);
            }
            $router = new Router();
            Routes::register($router, $services);
            $result = $router->dispatch($req);
            if ($result !== null) Response::json($result);
        } catch (HttpError $e) {
            Response::json(['error' => $e->getMessage()] + $e->extra, $e->status);
        } catch (\Throwable $e) {
            error_log('[esc-cms] ' . $e);
            Response::json(['error' => $production ? 'Something went wrong. Please try again.' : $e->getMessage()], 500);
        }
    }

    /** Lets the two websites call the public endpoints from the browser. Returns true for a finished preflight. */
    private function cors(Request $req): bool
    {
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        if ($origin !== '' && in_array($origin, $this->config['cors_origins'], true)) {
            header('Access-Control-Allow-Origin: ' . $origin);
            header('Vary: Origin');
            header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
            header('Access-Control-Allow-Headers: Content-Type');
            header('Access-Control-Max-Age: 600');
        }
        if ($req->method !== 'OPTIONS') return false;
        http_response_code(204);
        return true;
    }
}
