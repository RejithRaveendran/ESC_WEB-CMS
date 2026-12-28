<?php
declare(strict_types=1);

namespace Cms\Controllers;

use Cms\Content\Collections;
use Cms\Content\Exporter;

/** What the admin UI needs to start: the content model, and the dashboard overview. */
final class DashboardController extends Controller
{
    public function schema(): array
    {
        $user = $this->auth->require();
        $sites = [
            ['key' => 'esc', 'label' => 'ESC Website', 'url' => $this->s->config['site_urls']['esc']],
            ['key' => 'dvgw', 'label' => 'DVGW Website', 'url' => $this->s->config['site_urls']['dvgw']],
            ['key' => 'shared', 'label' => 'Shared', 'url' => null],
        ];
        return [
            'collections' => array_values(array_filter($this->collections->all, fn($c) => $this->auth->canAccessSite($user, $c['site']))),
            'sites' => array_values(array_filter($sites, fn($s) => $this->auth->canAccessSite($user, $s['key']))),
            'forms' => $this->s->forms->describe(),
            'exports' => Exporter::FILES,
            'maxUploadMb' => $this->s->config['max_upload_mb'],
        ];
    }

    public function dashboard(): array
    {
        $user = $this->auth->require();
        $visible = fn(?string $key) => ($c = $this->collections->all[$key] ?? null) && $this->auth->canAccessSite($user, $c['site']);

        $counts = [];
        foreach ($this->db->all('SELECT collection, data, published_data FROM entries') as $row) {
            if (!$visible($row['collection'])) continue;
            $counts[$row['collection']] ??= ['total' => 0, 'draft' => 0, 'changed' => 0, 'published' => 0];
            $counts[$row['collection']]['total']++;
            $counts[$row['collection']][Collections::status($row)]++;
        }

        $pending = [];
        $rows = $this->db->all('SELECT e.id, e.collection, e.slug, e.data, e.published_data, e.updated_at, u.name AS updated_by_name
            FROM entries e LEFT JOIN users u ON u.id = e.updated_by
            WHERE e.published_data IS NULL OR e.published_data <> e.data ORDER BY e.updated_at DESC');
        foreach ($rows as $row) {
            if (!$visible($row['collection'])) continue;
            $pending[] = $this->entrySummary($this->collections->all[$row['collection']], $row);
            if (count($pending) >= 10) break;
        }

        $sites = $this->userWebsites();
        $newMessages = $sites
            ? (int)$this->db->value('SELECT COUNT(*) FROM submissions WHERE status = ? AND site IN (' . self::placeholders($sites) . ')', ['new', ...$sites])
            : 0;

        $recent = $this->db->all('SELECT a.action, a.collection, a.entry_id, a.detail, a.created_at, u.name AS user_name
            FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
            WHERE a.collection IS NOT NULL ORDER BY a.id DESC LIMIT 40');
        $recent = array_values(array_filter($recent, fn($a) => $visible($a['collection'])));

        return [
            'counts' => $counts,
            'pending' => $pending,
            'newSubmissions' => $newMessages,
            'mediaCount' => (int)$this->db->value('SELECT COUNT(*) FROM media'),
            'recent' => array_slice($recent, 0, 12),
        ];
    }
}
