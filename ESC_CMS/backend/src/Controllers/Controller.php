<?php
declare(strict_types=1);

namespace Cms\Controllers;

use Cms\Auth\Auth;
use Cms\Content\Collections;
use Cms\Core\Db;
use Cms\Support\Services;

/** Base class: shortcuts to the shared services and helpers used by several controllers. */
abstract class Controller
{
    protected Db $db;
    protected Auth $auth;
    protected Collections $collections;

    public function __construct(protected Services $s)
    {
        $this->db = $s->db;
        $this->auth = $s->auth;
        $this->collections = $s->collections;
    }

    /** One entry as shown in lists. $row needs id, slug, data, published_data, updated_at. */
    protected function entrySummary(array $col, array $row): array
    {
        $data = Collections::decode($row['data']);
        return [
            'id' => (int)$row['id'],
            'collection' => $col['key'],
            'site' => $col['site'],
            'slug' => $row['slug'],
            'title' => $this->collections->titleOf($col, $data, $row['slug']),
            'status' => Collections::status($row),
            'sort' => (int)($row['sort'] ?? 0),
            'updatedAt' => $row['updated_at'],
            'updatedBy' => $row['updated_by_name'] ?? null,
        ];
    }

    /** The websites (esc, dvgw) the current user may see. */
    protected function userWebsites(): array
    {
        $u = $this->auth->require();
        return array_values(array_filter(['esc', 'dvgw'], fn($site) => $this->auth->canAccessSite($u, $site)));
    }

    protected static function placeholders(array $values): string
    {
        return implode(',', array_fill(0, count($values), '?'));
    }
}
