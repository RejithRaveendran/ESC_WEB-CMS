<?php
declare(strict_types=1);

namespace Cms\Auth;

use Cms\Core\Db;
use Cms\Http\HttpError;
use Cms\Http\Request;

/**
 * Session-based login with CSRF protection.
 *
 * Roles:
 *   admin     – everything, including users and the activity log
 *   publisher – edit, publish and delete content on their sites
 *   editor    – edit drafts on their sites; cannot publish or delete
 */
final class Auth
{
    public const ROLES = ['admin', 'publisher', 'editor'];
    public const SITES = ['esc', 'dvgw', 'shared'];

    private ?array $user = null;
    private bool $loaded = false;

    public function __construct(private Db $db, private array $config)
    {
    }

    public function startSession(): void
    {
        if (session_status() === PHP_SESSION_ACTIVE) return;
        session_name($this->config['session_name']);
        session_set_cookie_params([
            'lifetime' => 0,
            'path' => '/',
            'secure' => (bool)$this->config['secure_cookies'],
            'httponly' => true,
            'samesite' => 'Strict',
        ]);
        ini_set('session.use_strict_mode', '1');
        ini_set('session.gc_maxlifetime', (string)($this->config['session_hours'] * 3600));
        session_start();

        // Expire idle sessions.
        $now = time();
        if (isset($_SESSION['seen']) && $now - $_SESSION['seen'] > $this->config['session_hours'] * 3600) {
            $_SESSION = [];
            session_regenerate_id(true);
        }
        $_SESSION['seen'] = $now;
    }

    public function user(): ?array
    {
        if (!$this->loaded) {
            $this->loaded = true;
            $id = $_SESSION['uid'] ?? null;
            if ($id) {
                $u = $this->db->one('SELECT * FROM users WHERE id = ? AND active = 1', [$id]);
                $this->user = $u ? self::publicUser($u) : null;
            }
        }
        return $this->user;
    }

    public function require(): array
    {
        $u = $this->user();
        if (!$u) throw new HttpError(401, 'Please sign in');
        return $u;
    }

    public function requireAdmin(): array
    {
        $u = $this->require();
        if ($u['role'] !== 'admin') throw new HttpError(403, 'Administrator access required');
        return $u;
    }

    public function canAccessSite(array $u, string $site): bool
    {
        return $u['role'] === 'admin' || in_array($site, $u['sites'], true);
    }

    public function requireSite(string $site, bool $publish = false): array
    {
        $u = $this->require();
        if (!$this->canAccessSite($u, $site)) throw new HttpError(403, 'You do not have access to this site');
        if ($publish && $u['role'] === 'editor') throw new HttpError(403, 'Only publishers and administrators can do this');
        return $u;
    }

    public function checkCsrf(Request $req): void
    {
        if (in_array($req->method, ['GET', 'HEAD', 'OPTIONS'], true)) return;
        $token = $req->header('X-CSRF-Token') ?? '';
        if (empty($_SESSION['csrf']) || !hash_equals($_SESSION['csrf'], $token)) {
            throw new HttpError(403, 'Security token missing or expired. Please reload the page.');
        }
    }

    public function csrfToken(): string
    {
        if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(random_bytes(32));
        return $_SESSION['csrf'];
    }

    public function login(string $email, string $password, string $ip): array
    {
        $email = strtolower(trim($email));
        // Only FAILED attempts count, so colleagues sharing one office IP are never locked out
        // by normal sign-ins. Limits: 5 per account and 20 per IP address within 15 minutes.
        $blocked = 'Too many failed sign-in attempts. Try again in 15 minutes.';
        RateLimit::check($this->db, 'login-fail:' . $email, 5, 900, $blocked);
        RateLimit::check($this->db, 'login-fail:' . $ip, 20, 900, $blocked);

        $u = $this->db->one('SELECT * FROM users WHERE email = ?', [$email]);
        // Always run password_verify so response time does not reveal whether the e-mail exists.
        $hash = $u['password_hash'] ?? password_hash(random_bytes(12), PASSWORD_DEFAULT);
        $ok = password_verify($password, $hash);
        if (!$u || !$ok || !(int)$u['active']) {
            RateLimit::record($this->db, 'login-fail:' . $email);
            RateLimit::record($this->db, 'login-fail:' . $ip);
            throw new HttpError(401, 'E-mail or password is incorrect');
        }

        if (password_needs_rehash($u['password_hash'], PASSWORD_DEFAULT)) {
            $this->db->update('users', (int)$u['id'], ['password_hash' => password_hash($password, PASSWORD_DEFAULT)]);
        }
        RateLimit::clear($this->db, 'login-fail:' . $email);
        session_regenerate_id(true);
        $_SESSION['uid'] = (int)$u['id'];
        unset($_SESSION['csrf']);
        $this->db->update('users', (int)$u['id'], ['last_login_at' => Db::now()]);
        $this->loaded = false;
        return $this->user();
    }

    public function logout(): void
    {
        $_SESSION = [];
        if (ini_get('session.use_cookies')) {
            $p = session_get_cookie_params();
            setcookie(session_name(), '', ['expires' => time() - 42000, 'path' => $p['path'], 'secure' => $p['secure'], 'httponly' => true, 'samesite' => 'Strict']);
        }
        session_destroy();
    }

    public static function publicUser(array $u): array
    {
        $sites = $u['role'] === 'admin' ? self::SITES : array_values(array_filter(explode(',', (string)$u['sites'])));
        return [
            'id' => (int)$u['id'],
            'email' => $u['email'],
            'name' => $u['name'],
            'role' => $u['role'],
            'sites' => $sites,
            'active' => (bool)(int)$u['active'],
            'lastLoginAt' => $u['last_login_at'],
            'createdAt' => $u['created_at'],
        ];
    }

    public static function validatePassword(string $pw): void
    {
        if (strlen($pw) < 10) throw new HttpError(422, 'Password must be at least 10 characters');
        if (!preg_match('/[A-Za-z]/', $pw) || !preg_match('/\d/', $pw)) {
            throw new HttpError(422, 'Password must contain letters and numbers');
        }
    }
}
