<?php
declare(strict_types=1);

namespace Cms;

use Cms\Controllers\AuthController;
use Cms\Controllers\DashboardController;
use Cms\Controllers\EntryController;
use Cms\Controllers\MediaController;
use Cms\Controllers\PublicController;
use Cms\Controllers\SubmissionController;
use Cms\Controllers\UserController;
use Cms\Http\Router;
use Cms\Support\Services;

/** Every API endpoint, in one place. All paths are relative to /api. */
final class Routes
{
    public static function register(Router $r, Services $s): void
    {
        $auth = new AuthController($s);
        $r->post('/auth/login', [$auth, 'login']);
        $r->post('/auth/logout', [$auth, 'logout']);
        $r->get('/auth/me', [$auth, 'me']);
        $r->post('/auth/password', [$auth, 'changePassword']);

        $dashboard = new DashboardController($s);
        $r->get('/schema', [$dashboard, 'schema']);
        $r->get('/dashboard', [$dashboard, 'dashboard']);

        $entries = new EntryController($s);
        $r->get('/collections/{collection}/entries', [$entries, 'list']);
        $r->post('/collections/{collection}/entries', [$entries, 'create']);
        $r->post('/collections/{collection}/reorder', [$entries, 'reorder']);
        $r->get('/collections/{collection}/singleton', [$entries, 'singleton']);
        $r->get('/entries/{id}', [$entries, 'show']);
        $r->put('/entries/{id}', [$entries, 'update']);
        $r->delete('/entries/{id}', [$entries, 'delete']);
        $r->post('/entries/{id}/publish', [$entries, 'publish']);
        $r->post('/entries/{id}/unpublish', [$entries, 'unpublish']);
        $r->post('/entries/{id}/discard', [$entries, 'discard']);
        $r->get('/entries/{id}/revisions', [$entries, 'revisions']);
        $r->post('/entries/{id}/revisions/{rid}/restore', [$entries, 'restore']);

        $media = new MediaController($s);
        $r->get('/media', [$media, 'list']);
        $r->post('/media', [$media, 'upload']);
        $r->put('/media/{id}', [$media, 'update']);
        $r->delete('/media/{id}', [$media, 'delete']);

        $inbox = new SubmissionController($s);
        $r->get('/submissions', [$inbox, 'list']);
        $r->put('/submissions/{id}', [$inbox, 'update']);
        $r->delete('/submissions/{id}', [$inbox, 'delete']);

        $users = new UserController($s);
        $r->get('/users', [$users, 'list']);
        $r->post('/users', [$users, 'create']);
        $r->put('/users/{id}', [$users, 'update']);
        $r->get('/activity', [$users, 'activity']);

        // Public: called by the websites, no sign-in needed.
        $public = new PublicController($s);
        $r->get('/public/export/{site}/{file}', [$public, 'export']);
        $r->post('/public/forms/{site}/{form}', [$public, 'submitForm']);
        $r->get('/public/{site}/{collection}', [$public, 'list']);
        $r->get('/public/{site}/{collection}/{slug}', [$public, 'show']);
    }
}
