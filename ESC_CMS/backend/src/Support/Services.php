<?php
declare(strict_types=1);

namespace Cms\Support;

use Cms\Auth\Auth;
use Cms\Content\Collections;
use Cms\Content\Publisher;
use Cms\Core\Db;
use Cms\Forms\FormRegistry;

/** The shared services, created once per request and handed to every controller. */
final class Services
{
    public readonly Db $db;
    public readonly Auth $auth;
    public readonly Collections $collections;
    public readonly FormRegistry $forms;
    public readonly Publisher $publisher;
    public readonly AuditLog $audit;

    public function __construct(public readonly array $config)
    {
        $schema = dirname(__DIR__, 2) . '/schema';
        $this->db = new Db($config['db']);
        $this->auth = new Auth($this->db, $config);
        $this->collections = new Collections($this->db, require $schema . '/collections.php');
        $this->forms = new FormRegistry(require $schema . '/forms.php');
        $this->publisher = new Publisher($this->collections, $config['publish_dirs'] ?? []);
        $this->audit = new AuditLog($this->db, $this->auth);
    }
}
