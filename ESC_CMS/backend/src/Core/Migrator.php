<?php
declare(strict_types=1);

namespace Cms\Core;

/**
 * Creates the database tables. Safe to run repeatedly (CREATE TABLE IF NOT EXISTS).
 * Placeholders are swapped per driver so one schema serves MySQL and SQLite.
 */
final class Migrator
{
    private const TABLES = [
        'meta' => "
            k {key} PRIMARY KEY,
            v {text}",
        'users' => "
            id {id},
            email {key} NOT NULL UNIQUE,
            name {key} NOT NULL,
            password_hash {key} NOT NULL,
            role {short} NOT NULL DEFAULT 'editor',
            sites {key} NOT NULL DEFAULT '',
            active {int} NOT NULL DEFAULT 1,
            last_login_at {ts} NULL,
            created_at {ts} NOT NULL,
            updated_at {ts} NOT NULL",
        'entries' => "
            id {id},
            collection {short} NOT NULL,
            slug {key} NOT NULL,
            data {text} NOT NULL,
            published_data {text} NULL,
            published_at {ts} NULL,
            sort {int} NOT NULL DEFAULT 0,
            created_by {int} NULL,
            updated_by {int} NULL,
            created_at {ts} NOT NULL,
            updated_at {ts} NOT NULL,
            UNIQUE (collection, slug)",
        'revisions' => "
            id {id},
            entry_id {int} NOT NULL,
            data {text} NOT NULL,
            note {key} NULL,
            user_id {int} NULL,
            created_at {ts} NOT NULL",
        'media' => "
            id {id},
            file {key} NOT NULL,
            url {key} NOT NULL,
            original_name {key} NOT NULL,
            mime {short} NOT NULL,
            size {int} NOT NULL,
            width {int} NULL,
            height {int} NULL,
            alt_en {key} NOT NULL DEFAULT '',
            alt_de {key} NOT NULL DEFAULT '',
            uploaded_by {int} NULL,
            created_at {ts} NOT NULL",
        'submissions' => "
            id {id},
            site {short} NOT NULL,
            form {short} NOT NULL,
            data {text} NOT NULL,
            status {short} NOT NULL DEFAULT 'new',
            notes {text} NULL,
            ip {short} NULL,
            created_at {ts} NOT NULL,
            updated_at {ts} NOT NULL",
        'audit_log' => "
            id {id},
            user_id {int} NULL,
            action {short} NOT NULL,
            collection {short} NULL,
            entry_id {int} NULL,
            detail {key} NULL,
            ip {short} NULL,
            created_at {ts} NOT NULL",
        'rate_limits' => "
            id {id},
            k {key} NOT NULL,
            created_at {ts} NOT NULL",
    ];

    private const INDEXES = [
        'idx_entries_collection' => 'entries (collection, sort)',
        'idx_revisions_entry'    => 'revisions (entry_id, created_at)',
        'idx_submissions_site'   => 'submissions (site, status, created_at)',
        'idx_audit_created'      => 'audit_log (created_at)',
        'idx_rate_limits_k'      => 'rate_limits (k, created_at)',
    ];

    public static function run(Db $db): void
    {
        $types = $db->driver === 'mysql'
            ? ['{id}' => 'INT UNSIGNED AUTO_INCREMENT PRIMARY KEY', '{key}' => 'VARCHAR(191)', '{short}' => 'VARCHAR(64)',
               '{text}' => 'LONGTEXT', '{int}' => 'INT', '{ts}' => 'DATETIME']
            : ['{id}' => 'INTEGER PRIMARY KEY AUTOINCREMENT', '{key}' => 'TEXT', '{short}' => 'TEXT',
               '{text}' => 'TEXT', '{int}' => 'INTEGER', '{ts}' => 'TEXT'];
        $suffix = $db->driver === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';

        foreach (self::TABLES as $name => $cols) {
            $db->pdo->exec("CREATE TABLE IF NOT EXISTS $name (" . strtr($cols, $types) . ")$suffix");
        }
        foreach (self::INDEXES as $name => $on) {
            if ($db->driver === 'mysql') {
                [$table] = explode(' ', $on);
                $exists = $db->value('SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?', [$table, $name]);
                if (!$exists) $db->pdo->exec("CREATE INDEX $name ON $on");
            } else {
                $db->pdo->exec("CREATE INDEX IF NOT EXISTS $name ON $on");
            }
        }
        $db->exec('DELETE FROM meta WHERE k = ?', ['schema_version']);
        $db->insert('meta', ['k' => 'schema_version', 'v' => '1']);
    }
}
