<?php
declare(strict_types=1);

namespace Cms\Content;

use Cms\Core\Db;
use Cms\Http\HttpError;

/**
 * The content model (schema/collections.php): validation of entry data and
 * read access to published or draft entries.
 */
final class Collections
{
    public const LANGS = ['en', 'de'];
    private const TYPES = ['text', 'textarea', 'richtext', 'image', 'date', 'month', 'number', 'select', 'boolean', 'tags', 'list', 'repeater', 'blocks'];

    /** @var array<string, array> */
    public array $all;

    public function __construct(private Db $db, array $collections)
    {
        foreach ($collections as $key => &$c) {
            $c['key'] = $key;
            $c['singleton'] = $c['singleton'] ?? false;
            $c['sortable'] = $c['sortable'] ?? false;
            $c['titleField'] = $c['titleField'] ?? null;
            $c['slugField'] = $c['slugField'] ?? null;
            $c['orderBy'] = $c['orderBy'] ?? null; // a date field: newest first instead of manual order
            if ($c['orderBy']) $c['sortable'] = false;
            $c['singular'] = $c['singular'] ?? $c['label'];
            foreach ($c['fields'] as $f) self::checkField($key, $f);
        }
        $this->all = $collections;
    }

    private static function checkField(string $col, array $f): void
    {
        if (!in_array($f['type'], self::TYPES, true)) throw new \LogicException("Unknown field type {$f['type']} in $col");
        foreach ($f['fields'] ?? [] as $sub) self::checkField($col, $sub);
    }

    public function get(string $key): array
    {
        if (!isset($this->all[$key])) throw new HttpError(404, 'Unknown collection');
        return $this->all[$key];
    }

    // ------------------------------------------------------------------ validation

    private bool $requireFields = true;

    /**
     * Returns the cleaned data, or throws 422 with per-field errors.
     * $requireFields = false allows empty required fields (used for drafts).
     */
    public function clean(array $col, array $data, bool $requireFields = true): array
    {
        $this->requireFields = $requireFields;
        $errors = [];
        $out = [];
        foreach ($col['fields'] as $f) {
            $out[$f['name']] = $this->cleanField($f, $data[$f['name']] ?? null, $f['name'], $errors);
        }
        if ($errors) throw HttpError::fields($errors);
        return $out;
    }

    private function cleanField(array $f, mixed $v, string $path, array &$errors): mixed
    {
        if (!empty($f['i18n'])) {
            $v = is_array($v) ? $v : [];
            $r = [];
            foreach (self::LANGS as $lang) $r[$lang] = $this->cleanValue($f, $v[$lang] ?? null, "$path.$lang", $errors);
            if ($this->requireFields && !empty($f['required']) && self::isEmpty($r['en'])) $errors["$path.en"] = 'Required';
            return $r;
        }
        $r = $this->cleanValue($f, $v, $path, $errors);
        if ($this->requireFields && !empty($f['required']) && self::isEmpty($r)) $errors[$path] = 'Required';
        return $r;
    }

    private function cleanValue(array $f, mixed $v, string $path, array &$errors): mixed
    {
        switch ($f['type']) {
            case 'text':
            case 'textarea':
            case 'image':
                if ($v !== null && !is_scalar($v)) { $errors[$path] = 'Must be text'; return ''; }
                $s = (string)($v ?? '');
                if ($f['type'] === 'image' && $s !== '' && !HtmlSanitizer::safeUrl($s)) { $errors[$path] = 'Invalid image URL'; return ''; }
                return $s;
            case 'richtext':
                return HtmlSanitizer::sanitize(is_string($v) ? $v : '');
            case 'date':
                $s = is_string($v) ? trim($v) : '';
                if ($s !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $s)) $errors[$path] = 'Use the format YYYY-MM-DD';
                return $s;
            case 'month':
                $s = is_string($v) ? trim($v) : '';
                if ($s !== '' && !preg_match('/^\d{4}-\d{2}$/', $s)) $errors[$path] = 'Use the format YYYY-MM';
                return $s;
            case 'number':
                if ($v === null || $v === '') return null;
                if (!is_numeric($v)) { $errors[$path] = 'Must be a number'; return null; }
                return $v + 0;
            case 'boolean':
                return (bool)$v;
            case 'select':
                $s = is_string($v) ? $v : '';
                if ($s !== '' && !in_array($s, $f['options'], true)) $errors[$path] = 'Not an allowed option';
                return $s;
            case 'tags':
            case 'list':
                if (!is_array($v)) return [];
                $items = [];
                foreach (array_values($v) as $item) {
                    if (!is_scalar($item)) { $errors[$path] = 'Each item must be text'; continue; }
                    $item = (string)$item;
                    if ($f['type'] === 'tags') $item = trim($item);
                    if ($item !== '') $items[] = $item;
                }
                return $items;
            case 'repeater':
                if (!is_array($v)) return [];
                $rows = [];
                foreach (array_values($v) as $i => $row) {
                    $row = is_array($row) ? $row : [];
                    $clean = [];
                    foreach ($f['fields'] as $sub) {
                        $clean[$sub['name']] = $this->cleanField($sub, $row[$sub['name']] ?? null, "$path.$i.{$sub['name']}", $errors);
                    }
                    $rows[] = $clean;
                }
                return $rows;
            case 'blocks':
                if (!is_array($v)) return [];
                $blocks = [];
                foreach (array_values($v) as $i => $b) {
                    if (!is_array($b)) continue;
                    if (isset($b['h']) && is_string($b['h'])) $blocks[] = ['h' => $b['h']];
                    elseif (isset($b['p']) && is_string($b['p'])) $blocks[] = ['p' => $b['p']];
                    elseif (isset($b['ul']) && is_array($b['ul'])) $blocks[] = ['ul' => array_values(array_map('strval', array_filter($b['ul'], 'is_scalar')))];
                    else $errors["$path.$i"] = 'Unknown block';
                }
                return $blocks;
        }
        return null;
    }

    private static function isEmpty(mixed $v): bool
    {
        return $v === null || $v === '' || $v === [];
    }

    public static function slugify(string $s): string
    {
        $s = strtr(mb_strtolower($s), ['ä' => 'ae', 'ö' => 'oe', 'ü' => 'ue', 'ß' => 'ss']);
        $s = preg_replace('/[^a-z0-9]+/', '-', $s);
        return trim(substr($s, 0, 80), '-') ?: 'item';
    }

    public static function validSlug(string $s): bool
    {
        return (bool)preg_match('/^[a-z0-9][a-z0-9-]{0,119}$/', $s);
    }

    // ------------------------------------------------------------------ entries

    public static function decode(?string $json): ?array
    {
        if ($json === null) return null;
        $d = json_decode($json, true);
        return is_array($d) ? $d : [];
    }

    public static function encode(array $data): string
    {
        return json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    }

    public function titleOf(array $col, array $data, string $slug): string
    {
        $tf = $col['titleField'];
        if ($tf && isset($data[$tf])) {
            $v = $data[$tf];
            if (is_array($v)) $v = $v['en'] ?: ($v['de'] ?? '');
            if (is_string($v) && $v !== '') return $v;
        }
        return $slug;
    }

    public static function status(array $row): string
    {
        if ($row['published_data'] === null) return 'draft';
        return $row['published_data'] === $row['data'] ? 'published' : 'changed';
    }

    /** Normalises slug rules: slugField mirrors the slug, singletons use "main". */
    public function resolveSlug(array $col, ?string $slug, array $data): string
    {
        if ($col['singleton']) return 'main';
        $slug = trim((string)$slug);
        if ($slug === '') $slug = self::slugify($this->titleOf($col, $data, ''));
        if (!self::validSlug($slug)) throw HttpError::fields(['slug' => 'Use lower-case letters, numbers and dashes only']);
        return $slug;
    }

    public function withSlugField(array $col, string $slug, array $data): array
    {
        if ($col['slugField']) $data = [$col['slugField'] => $slug] + $data;
        return $data;
    }

    /** Published (or draft, for previews) entries of a collection, in display order. */
    public function items(string $collection, bool $draft = false): array
    {
        $col = $this->get($collection);
        $field = $draft ? 'data' : 'published_data';
        $rows = $this->db->all("SELECT slug, $field AS d FROM entries WHERE collection = ? AND $field IS NOT NULL ORDER BY sort, id", [$collection]);
        $items = array_map(fn($r) => ['slug' => $r['slug'], 'data' => $this->withSlugField($col, $r['slug'], self::decode($r['d']))], $rows);
        return $this->ordered($col, $items, fn($i) => $i['data']);
    }

    /** Applies the collection's orderBy (newest first); stable, so equal dates keep their manual order. */
    public function ordered(array $col, array $items, callable $dataOf): array
    {
        $by = $col['orderBy'];
        if (!$by) return $items;
        $keyed = array_map(null, $items, array_keys($items));
        usort($keyed, fn($a, $b) => [(string)($dataOf($b[0])[$by] ?? ''), $a[1]] <=> [(string)($dataOf($a[0])[$by] ?? ''), $b[1]]);
        return array_column($keyed, 0);
    }

    public function singleton(string $collection, bool $draft = false): array
    {
        $items = $this->items($collection, $draft);
        return $items[0]['data'] ?? [];
    }
}
