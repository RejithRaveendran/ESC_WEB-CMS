<?php
declare(strict_types=1);

namespace Cms\Core;

use PDO;

/** Thin PDO wrapper. All SQL in the CMS is written to run on both MySQL and SQLite. */
final class Db
{
    public PDO $pdo;
    public string $driver;

    public function __construct(array $cfg)
    {
        $this->driver = $cfg['driver'];
        $opts = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
        ];
        if ($this->driver === 'mysql') {
            $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $cfg['host'], $cfg['port'], $cfg['name']);
            $this->pdo = new PDO($dsn, $cfg['user'], $cfg['pass'], $opts);
            $this->pdo->exec("SET time_zone = '+00:00'");
        } elseif ($this->driver === 'sqlite') {
            $dir = dirname($cfg['path']);
            if (!is_dir($dir)) mkdir($dir, 0775, true);
            $this->pdo = new PDO('sqlite:' . $cfg['path'], null, null, $opts);
            $this->pdo->exec('PRAGMA foreign_keys = ON');
            $this->pdo->exec('PRAGMA journal_mode = WAL');
        } else {
            throw new \RuntimeException('Unsupported database driver: ' . $this->driver);
        }
    }

    public function all(string $sql, array $params = []): array
    {
        $st = $this->pdo->prepare($sql);
        $st->execute($params);
        return $st->fetchAll();
    }

    public function one(string $sql, array $params = []): ?array
    {
        $st = $this->pdo->prepare($sql);
        $st->execute($params);
        $row = $st->fetch();
        return $row === false ? null : $row;
    }

    public function value(string $sql, array $params = []): mixed
    {
        $st = $this->pdo->prepare($sql);
        $st->execute($params);
        $v = $st->fetchColumn();
        return $v === false ? null : $v;
    }

    public function exec(string $sql, array $params = []): int
    {
        $st = $this->pdo->prepare($sql);
        $st->execute($params);
        return $st->rowCount();
    }

    public function insert(string $table, array $row): int
    {
        $cols = array_keys($row);
        $sql = sprintf(
            'INSERT INTO %s (%s) VALUES (%s)',
            $table,
            implode(', ', $cols),
            implode(', ', array_map(fn($c) => ':' . $c, $cols))
        );
        $this->exec($sql, array_combine(array_map(fn($c) => ':' . $c, $cols), array_values($row)));
        return (int)$this->pdo->lastInsertId();
    }

    public function update(string $table, int $id, array $row): void
    {
        $sets = implode(', ', array_map(fn($c) => "$c = :$c", array_keys($row)));
        $params = array_combine(array_map(fn($c) => ':' . $c, array_keys($row)), array_values($row));
        $params[':__id'] = $id;
        $this->exec("UPDATE $table SET $sets WHERE id = :__id", $params);
    }

    public function transaction(callable $fn): mixed
    {
        $this->pdo->beginTransaction();
        try {
            $r = $fn($this);
            $this->pdo->commit();
            return $r;
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }

    public static function now(): string
    {
        return gmdate('Y-m-d H:i:s');
    }
}
