<?php
declare(strict_types=1);

namespace Cms\Controllers;

use Cms\Content\Collections;
use Cms\Core\Db;
use Cms\Http\HttpError;
use Cms\Http\Request;

/**
 * Creating, editing, publishing and versioning entries.
 * Changes to live content (publish, unpublish, delete, reorder) rewrite the website files.
 */
final class EntryController extends Controller
{
    private const KEEP_REVISIONS = 50;

    // ---------------------------------------------------------------- reading

    public function list(Request $req): array
    {
        $col = $this->collectionFor($req);
        $rows = $this->db->all('SELECT e.id, e.slug, e.data, e.published_data, e.sort, e.updated_at, u.name AS updated_by_name
            FROM entries e LEFT JOIN users u ON u.id = e.updated_by WHERE e.collection = ? ORDER BY e.sort, e.id', [$col['key']]);
        $rows = $this->collections->ordered($col, $rows, fn($r) => Collections::decode($r['data']));
        $items = array_map(fn($r) => $this->entrySummary($col, $r), $rows);

        $search = mb_strtolower(trim((string)($req->query['q'] ?? '')));
        if ($search !== '') {
            $items = array_values(array_filter($items, fn($i) => str_contains(mb_strtolower($i['title'] . ' ' . $i['slug']), $search)));
        }
        $status = (string)($req->query['status'] ?? '');
        if ($status !== '') $items = array_values(array_filter($items, fn($i) => $i['status'] === $status));
        return ['items' => $items];
    }

    public function show(Request $req): array
    {
        [$col, $row] = $this->entryFor($req);
        return ['entry' => $this->full($col, $row)];
    }

    /** Single-page sections (e.g. Company details) are created on first open. */
    public function singleton(Request $req): array
    {
        $col = $this->collectionFor($req);
        if (!$col['singleton']) throw new HttpError(400, 'Not a single-page section');
        $row = $this->db->one('SELECT * FROM entries WHERE collection = ? AND slug = ?', [$col['key'], 'main']);
        if (!$row) {
            $id = $this->insert($col, 'main', $this->collections->clean($col, [], false), 0);
            $row = $this->row($id);
        }
        return ['entry' => $this->full($col, $row)];
    }

    public function revisions(Request $req): array
    {
        [, $row] = $this->entryFor($req);
        return ['revisions' => $this->db->all('SELECT r.id, r.note, r.created_at, u.name AS user_name
            FROM revisions r LEFT JOIN users u ON u.id = r.user_id WHERE r.entry_id = ? ORDER BY r.id DESC LIMIT 50', [$row['id']])];
    }

    // ---------------------------------------------------------------- drafts

    public function create(Request $req): array
    {
        $col = $this->collectionFor($req);
        if ($col['singleton']) throw new HttpError(400, 'This section has a single page; edit it instead');
        [$data, $slug] = $this->validate($col, $req->json(), null);
        $sort = (int)$this->db->value('SELECT COALESCE(MAX(sort), 0) + 10 FROM entries WHERE collection = ?', [$col['key']]);
        $id = $this->insert($col, $slug, $data, $sort);
        $this->revision($id, $data, 'Created');
        $this->s->audit->record('created', $req, $col['key'], $id, $this->collections->titleOf($col, $data, $slug));
        return ['entry' => $this->full($col, $this->row($id))];
    }

    public function update(Request $req): array
    {
        [$col, $row] = $this->entryFor($req);
        $body = $req->json();
        // Optimistic locking: never overwrite someone else's newer save.
        if (!empty($body['updatedAt']) && $body['updatedAt'] !== $row['updated_at']) {
            throw new HttpError(409, 'Someone else saved this entry while you were editing. Reload to see their changes.');
        }
        [$data, $slug] = $this->validate($col, $body, $row);
        if ($slug !== $row['slug'] && $row['published_data'] !== null && $this->auth->user()['role'] === 'editor') {
            throw new HttpError(403, 'Only publishers can change the ID of a published entry');
        }
        $encoded = Collections::encode($data);
        $this->db->update('entries', (int)$row['id'], ['slug' => $slug, 'data' => $encoded, 'updated_by' => $this->userId(), 'updated_at' => Db::now()]);
        if ($encoded !== $row['data']) {
            $this->revision((int)$row['id'], $data, 'Saved');
            $this->s->audit->record('saved', $req, $col['key'], (int)$row['id'], $this->collections->titleOf($col, $data, $slug));
        }
        return ['entry' => $this->full($col, $this->row((int)$row['id']))];
    }

    public function discard(Request $req): array
    {
        [$col, $row] = $this->entryFor($req);
        if ($row['published_data'] === null) throw new HttpError(400, 'There is no published version to go back to');
        $this->db->update('entries', (int)$row['id'], ['data' => $row['published_data'], 'updated_by' => $this->userId(), 'updated_at' => Db::now()]);
        $this->s->audit->record('discarded_changes', $req, $col['key'], (int)$row['id'], $row['slug']);
        return ['entry' => $this->full($col, $this->row((int)$row['id']))];
    }

    public function restore(Request $req): array
    {
        [$col, $row] = $this->entryFor($req);
        $rev = $this->db->one('SELECT * FROM revisions WHERE id = ? AND entry_id = ?', [$req->intParam('rid'), $row['id']]);
        if (!$rev) throw new HttpError(404, 'Version not found');
        // Clean against the current schema in case fields changed since.
        $data = $this->collections->clean($col, Collections::decode($rev['data']), false);
        $this->db->update('entries', (int)$row['id'], ['data' => Collections::encode($data), 'updated_by' => $this->userId(), 'updated_at' => Db::now()]);
        $this->revision((int)$row['id'], $data, 'Restored version from ' . $rev['created_at']);
        $this->s->audit->record('restored', $req, $col['key'], (int)$row['id'], $row['slug']);
        return ['entry' => $this->full($col, $this->row((int)$row['id']))];
    }

    // ---------------------------------------------------------------- live content

    public function publish(Request $req): array
    {
        [$col, $row] = $this->entryFor($req, true);
        $data = Collections::decode($row['data']);
        $this->collections->clean($col, $data); // required fields must be filled before going live
        $this->db->update('entries', (int)$row['id'], ['published_data' => $row['data'], 'published_at' => Db::now()]);
        $this->revision((int)$row['id'], $data, 'Published');
        $this->s->audit->record('published', $req, $col['key'], (int)$row['id'], $this->collections->titleOf($col, $data, $row['slug']));
        return ['entry' => $this->full($col, $this->row((int)$row['id'])), 'website' => $this->updateWebsites($col)];
    }

    public function unpublish(Request $req): array
    {
        [$col, $row] = $this->entryFor($req, true);
        if ($col['singleton']) throw new HttpError(400, 'Single-page sections cannot be unpublished');
        $this->db->update('entries', (int)$row['id'], ['published_data' => null, 'published_at' => null]);
        $this->s->audit->record('unpublished', $req, $col['key'], (int)$row['id'], $this->collections->titleOf($col, Collections::decode($row['data']), $row['slug']));
        return ['entry' => $this->full($col, $this->row((int)$row['id'])), 'website' => $this->updateWebsites($col)];
    }

    public function delete(Request $req): array
    {
        [$col, $row] = $this->entryFor($req, true);
        if ($col['singleton']) throw new HttpError(400, 'Single-page sections cannot be deleted');
        $this->db->transaction(function (Db $db) use ($row) {
            $db->exec('DELETE FROM revisions WHERE entry_id = ?', [$row['id']]);
            $db->exec('DELETE FROM entries WHERE id = ?', [$row['id']]);
        });
        $this->s->audit->record('deleted', $req, $col['key'], (int)$row['id'], $this->collections->titleOf($col, Collections::decode($row['data']), $row['slug']));
        $website = $row['published_data'] !== null ? $this->updateWebsites($col) : ['ok' => true, 'problems' => []];
        return ['ok' => true, 'website' => $website];
    }

    public function reorder(Request $req): array
    {
        $col = $this->collectionFor($req);
        $ids = array_map('intval', (array)($req->json()['ids'] ?? []));
        $this->db->transaction(function (Db $db) use ($ids, $col) {
            foreach ($ids as $i => $id) {
                $db->exec('UPDATE entries SET sort = ? WHERE id = ? AND collection = ?', [($i + 1) * 10, $id, $col['key']]);
            }
        });
        $this->s->audit->record('reordered', $req, $col['key']);
        return ['ok' => true, 'website' => $this->updateWebsites($col)];
    }

    // ---------------------------------------------------------------- helpers

    private function collectionFor(Request $req, bool $publish = false): array
    {
        $col = $this->collections->get($req->param('collection'));
        $this->auth->requireSite($col['site'], $publish);
        return $col;
    }

    /** @return array{0: array, 1: array} [collection, row] */
    private function entryFor(Request $req, bool $publish = false): array
    {
        $this->auth->require();
        $row = $this->row($req->intParam('id'));
        if (!$row) throw new HttpError(404, 'Entry not found');
        $col = $this->collections->get($row['collection']);
        $this->auth->requireSite($col['site'], $publish);
        return [$col, $row];
    }

    private function row(int $id): ?array
    {
        return $this->db->one('SELECT * FROM entries WHERE id = ?', [$id]);
    }

    private function full(array $col, array $row): array
    {
        return $this->entrySummary($col, $row) + [
            'data' => Collections::decode($row['data']),
            'hasPublished' => $row['published_data'] !== null,
            'publishedAt' => $row['published_at'],
            'createdAt' => $row['created_at'],
        ];
    }

    private function userId(): int
    {
        return $this->auth->user()['id'];
    }

    private function insert(array $col, string $slug, array $data, int $sort): int
    {
        $now = Db::now();
        return $this->db->insert('entries', [
            'collection' => $col['key'], 'slug' => $slug, 'data' => Collections::encode($data), 'published_data' => null,
            'sort' => $sort, 'created_by' => $this->userId(), 'updated_by' => $this->userId(), 'created_at' => $now, 'updated_at' => $now,
        ]);
    }

    /**
     * Validates a draft and its ID together, so the editor sees every problem at once.
     * Drafts may leave required fields empty; those are enforced when publishing.
     * @return array{0: array, 1: string} [data, slug]
     */
    private function validate(array $col, array $body, ?array $row): array
    {
        $errors = [];
        $data = [];
        try {
            $data = $this->collections->clean($col, is_array($body['data'] ?? null) ? $body['data'] : [], false);
        } catch (HttpError $e) {
            if ($e->status !== 422) throw $e;
            $errors = $e->extra['fields'] ?? [];
        }
        $slug = '';
        try {
            $slug = $this->collections->resolveSlug($col, $body['slug'] ?? ($row['slug'] ?? null), $data);
            if (!$row || $slug !== $row['slug']) {
                $taken = $this->db->value('SELECT id FROM entries WHERE collection = ? AND slug = ? AND id <> ?', [$col['key'], $slug, (int)($row['id'] ?? 0)]);
                if ($taken) $errors['slug'] = 'This ID is already used by another entry';
            }
        } catch (HttpError $e) {
            if ($e->status !== 422) throw $e;
            $errors += $e->extra['fields'] ?? [];
        }
        if ($errors) throw HttpError::fields($errors);
        return [$data, $slug];
    }

    private function revision(int $entryId, array $data, string $note): void
    {
        $this->db->insert('revisions', ['entry_id' => $entryId, 'data' => Collections::encode($data), 'note' => $note, 'user_id' => $this->userId(), 'created_at' => Db::now()]);
        $oldest = $this->db->value('SELECT id FROM revisions WHERE entry_id = ? ORDER BY id DESC LIMIT 1 OFFSET ' . (self::KEEP_REVISIONS - 1), [$entryId]);
        if ($oldest) $this->db->exec('DELETE FROM revisions WHERE entry_id = ? AND id < ?', [$entryId, $oldest]);
    }

    /** Rewrites the website data files that depend on this collection. */
    private function updateWebsites(array $col): array
    {
        $result = $this->s->publisher->publish($this->s->publisher->sitesFor($col['key']));
        return ['ok' => !$result['problems'], 'problems' => $result['problems']];
    }
}
