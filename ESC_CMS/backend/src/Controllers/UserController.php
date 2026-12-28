<?php
declare(strict_types=1);

namespace Cms\Controllers;

use Cms\Auth\Auth;
use Cms\Core\Db;
use Cms\Http\HttpError;
use Cms\Http\Request;

/** User accounts and the activity log (administrators only). */
final class UserController extends Controller
{
    public function list(): array
    {
        $this->auth->requireAdmin();
        return ['items' => array_map([Auth::class, 'publicUser'], $this->db->all('SELECT * FROM users ORDER BY name'))];
    }

    public function create(Request $req): array
    {
        $this->auth->requireAdmin();
        $row = $this->clean($req->json(), true);
        if ($this->db->value('SELECT id FROM users WHERE email = ?', [$row['email']])) {
            throw new HttpError(422, 'A user with this e-mail already exists');
        }
        $now = Db::now();
        $id = $this->db->insert('users', $row + ['active' => 1, 'created_at' => $now, 'updated_at' => $now]);
        $this->s->audit->record('user_created', $req, null, $id, $row['email']);
        return ['user' => Auth::publicUser($this->db->one('SELECT * FROM users WHERE id = ?', [$id]))];
    }

    public function update(Request $req): array
    {
        $me = $this->auth->requireAdmin();
        $id = $req->intParam('id');
        $existing = $this->db->one('SELECT * FROM users WHERE id = ?', [$id]);
        if (!$existing) throw new HttpError(404, 'User not found');

        $row = $this->clean($req->json(), false);
        $demotesSelf = $id === $me['id'] && ((isset($row['role']) && $row['role'] !== 'admin') || (isset($row['active']) && !$row['active']));
        if ($demotesSelf) throw new HttpError(422, 'You cannot remove your own administrator access');
        if (isset($row['email']) && $this->db->value('SELECT id FROM users WHERE email = ? AND id <> ?', [$row['email'], $id])) {
            throw new HttpError(422, 'A user with this e-mail already exists');
        }
        $this->db->update('users', $id, $row + ['updated_at' => Db::now()]);
        $this->s->audit->record('user_updated', $req, null, $id, $existing['email']);
        return ['user' => Auth::publicUser($this->db->one('SELECT * FROM users WHERE id = ?', [$id]))];
    }

    public function activity(): array
    {
        $this->auth->requireAdmin();
        return ['items' => $this->db->all('SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 300')];
    }

    /** Validates the editable user fields. Only fields present in $body are changed. */
    private function clean(array $body, bool $creating): array
    {
        $out = [];
        if ($creating || isset($body['email'])) {
            $email = strtolower(trim((string)($body['email'] ?? '')));
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) throw new HttpError(422, 'Enter a valid e-mail address');
            $out['email'] = $email;
        }
        if ($creating || isset($body['name'])) {
            $name = trim((string)($body['name'] ?? ''));
            if ($name === '') throw new HttpError(422, 'Enter a name');
            $out['name'] = mb_substr($name, 0, 120);
        }
        if ($creating || isset($body['role'])) {
            $role = (string)($body['role'] ?? 'editor');
            if (!in_array($role, Auth::ROLES, true)) throw new HttpError(422, 'Invalid role');
            $out['role'] = $role;
        }
        if ($creating || isset($body['sites'])) {
            $out['sites'] = implode(',', array_values(array_intersect(Auth::SITES, (array)($body['sites'] ?? []))));
        }
        if (isset($body['active'])) $out['active'] = $body['active'] ? 1 : 0;
        if (!empty($body['password'])) {
            Auth::validatePassword((string)$body['password']);
            $out['password_hash'] = password_hash((string)$body['password'], PASSWORD_DEFAULT);
        } elseif ($creating) {
            throw new HttpError(422, 'Set a starting password');
        }
        return $out;
    }
}
