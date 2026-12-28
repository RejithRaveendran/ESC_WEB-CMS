<?php
declare(strict_types=1);

namespace Cms\Support;

use Cms\Auth\Auth;
use Cms\Core\Db;
use Cms\Http\Request;

/** Records who did what, shown in the dashboard and the activity log. */
final class AuditLog
{
    public function __construct(private Db $db, private Auth $auth)
    {
    }

    public function record(string $action, Request $req, ?string $collection = null, ?int $entryId = null, ?string $detail = null): void
    {
        $user = $this->auth->user();
        $this->db->insert('audit_log', [
            'user_id' => $user['id'] ?? null,
            'action' => $action,
            'collection' => $collection,
            'entry_id' => $entryId,
            'detail' => $detail === null ? null : mb_substr($detail, 0, 180),
            'ip' => $req->ip(),
            'created_at' => Db::now(),
        ]);
    }
}
