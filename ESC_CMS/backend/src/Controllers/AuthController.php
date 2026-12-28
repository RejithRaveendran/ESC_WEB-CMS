<?php
declare(strict_types=1);

namespace Cms\Controllers;

use Cms\Auth\Auth;
use Cms\Core\Db;
use Cms\Http\HttpError;
use Cms\Http\Request;

/** Sign-in, sign-out, the current user and password changes. */
final class AuthController extends Controller
{
    public function login(Request $req): array
    {
        $body = $req->json();
        $user = $this->auth->login((string)($body['email'] ?? ''), (string)($body['password'] ?? ''), $req->ip());
        $this->s->audit->record('login', $req);
        return ['user' => $user, 'csrf' => $this->auth->csrfToken()];
    }

    public function logout(): array
    {
        $this->auth->logout();
        return ['ok' => true];
    }

    public function me(): array
    {
        $user = $this->auth->user();
        return ['user' => $user, 'csrf' => $user ? $this->auth->csrfToken() : null];
    }

    public function changePassword(Request $req): array
    {
        $user = $this->auth->require();
        $body = $req->json();
        $row = $this->db->one('SELECT password_hash FROM users WHERE id = ?', [$user['id']]);
        if (!password_verify((string)($body['current'] ?? ''), $row['password_hash'])) {
            throw new HttpError(422, 'Current password is incorrect');
        }
        Auth::validatePassword((string)($body['new'] ?? ''));
        $this->db->update('users', $user['id'], ['password_hash' => password_hash((string)$body['new'], PASSWORD_DEFAULT), 'updated_at' => Db::now()]);
        $this->s->audit->record('password_changed', $req);
        return ['ok' => true];
    }
}
