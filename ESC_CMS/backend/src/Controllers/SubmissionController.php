<?php
declare(strict_types=1);

namespace Cms\Controllers;

use Cms\Content\Collections;
use Cms\Core\Db;
use Cms\Forms\FormRegistry;
use Cms\Http\HttpError;
use Cms\Http\Request;

/** The inbox: messages sent through the website forms. */
final class SubmissionController extends Controller
{
    private const STATUSES = ['new', 'in_progress', 'done', 'spam'];

    public function list(Request $req): array
    {
        $sites = $this->userWebsites();
        $site = (string)($req->query['site'] ?? '');
        if ($site !== '') $sites = array_values(array_intersect($sites, [$site]));
        if (!$sites) return ['items' => []];

        $sql = 'SELECT * FROM submissions WHERE site IN (' . self::placeholders($sites) . ')';
        $params = $sites;
        $status = (string)($req->query['status'] ?? '');
        if ($status !== '') {
            $sql .= ' AND status = ?';
            $params[] = $status;
        }
        return ['items' => array_map([$this, 'present'], $this->db->all($sql . ' ORDER BY id DESC LIMIT 500', $params))];
    }

    public function update(Request $req): array
    {
        $row = $this->find($req);
        $body = $req->json();
        $status = (string)($body['status'] ?? $row['status']);
        if (!in_array($status, self::STATUSES, true)) throw new HttpError(422, 'Invalid status');
        $this->db->update('submissions', (int)$row['id'], [
            'status' => $status,
            'notes' => mb_substr((string)($body['notes'] ?? $row['notes'] ?? ''), 0, 5000),
            'updated_at' => Db::now(),
        ]);
        return ['ok' => true];
    }

    public function delete(Request $req): array
    {
        $user = $this->auth->require();
        if ($user['role'] === 'editor') throw new HttpError(403, 'Only publishers and administrators can delete messages');
        $row = $this->find($req);
        $this->db->exec('DELETE FROM submissions WHERE id = ?', [$row['id']]);
        $this->s->audit->record('deleted_message', $req, null, (int)$row['id'], $row['form']);
        return ['ok' => true];
    }

    private function find(Request $req): array
    {
        $row = $this->db->one('SELECT * FROM submissions WHERE id = ?', [$req->intParam('id')]);
        if (!$row || !in_array($row['site'], $this->userWebsites(), true)) throw new HttpError(404, 'Message not found');
        return $row;
    }

    private function present(array $r): array
    {
        $def = null;
        try {
            $def = $this->s->forms->get($r['site'], $r['form']);
        } catch (HttpError) {
            // form removed from schema/forms.php since; still show the message
        }
        return [
            'id' => (int)$r['id'],
            'reference' => $def ? FormRegistry::reference($def, (int)$r['id'], $r['created_at']) : '#' . $r['id'],
            'site' => $r['site'],
            'form' => $r['form'],
            'data' => Collections::decode($r['data']),
            'status' => $r['status'],
            'notes' => $r['notes'] ?? '',
            'createdAt' => $r['created_at'],
            'updatedAt' => $r['updated_at'],
        ];
    }
}
