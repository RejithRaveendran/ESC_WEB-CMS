<?php
declare(strict_types=1);

namespace Cms\Controllers;

use Cms\Auth\RateLimit;
use Cms\Content\Collections;
use Cms\Content\Exporter;
use Cms\Core\Db;
use Cms\Forms\FormRegistry;
use Cms\Http\HttpError;
use Cms\Http\Request;
use Cms\Http\Response;

/**
 * Endpoints the public websites call: read-only content and form submissions.
 * Signed-in editors can add ?preview=1 to the read endpoints to see drafts.
 */
final class PublicController extends Controller
{
    private const FORM_LIMIT = 5;           // messages per visitor (IP) ...
    private const FORM_WINDOW = 600;        // ... per 10 minutes

    public function export(Request $req): null
    {
        $draft = $this->previewRequested($req);
        [$body, $type] = (new Exporter($this->collections, $draft))->render($req->param('site'), $req->param('file'));
        Response::raw($body, $type, 200, $draft ? 'no-store' : 'public, max-age=60');
        return null;
    }

    public function list(Request $req): array
    {
        $col = $this->publicCollection($req);
        $draft = $this->previewRequested($req);
        if ($col['singleton']) return ['item' => $this->collections->singleton($col['key'], $draft)];
        return ['items' => array_map(fn($i) => ['slug' => $i['slug']] + $i['data'], $this->collections->items($col['key'], $draft))];
    }

    public function show(Request $req): array
    {
        $col = $this->publicCollection($req);
        foreach ($this->collections->items($col['key'], $this->previewRequested($req)) as $item) {
            if ($item['slug'] === $req->param('slug')) return ['item' => ['slug' => $item['slug']] + $item['data']];
        }
        throw new HttpError(404, 'Not found');
    }

    /** Stores a website form in the inbox and returns a reference number for the visitor. */
    public function submitForm(Request $req): array
    {
        $def = $this->s->forms->get($req->param('site'), $req->param('form'));
        $input = $req->json();
        // Spam trap: bots fill the hidden "website" field. Pretend success, store nothing.
        if (!empty($input['website'])) return ['ok' => true, 'reference' => FormRegistry::reference($def, 0, Db::now())];

        $data = $this->s->forms->validate($def, $input);
        RateLimit::hit($this->db, 'form:' . $req->ip(), self::FORM_LIMIT, self::FORM_WINDOW, 'Too many messages sent. Please try again later.');

        $now = Db::now();
        $id = $this->db->insert('submissions', [
            'site' => $req->param('site'), 'form' => $req->param('form'), 'data' => Collections::encode($data),
            'status' => 'new', 'ip' => $req->ip(), 'created_at' => $now, 'updated_at' => $now,
        ]);
        return ['ok' => true, 'reference' => FormRegistry::reference($def, $id, $now)];
    }

    private function publicCollection(Request $req): array
    {
        $col = $this->collections->get($req->param('collection'));
        $site = $req->param('site');
        if ($col['site'] !== $site && $col['site'] !== 'shared') throw new HttpError(404, 'Not found');
        return $col;
    }

    private function previewRequested(Request $req): bool
    {
        if (empty($req->query['preview'])) return false;
        $this->auth->require();
        return true;
    }
}
