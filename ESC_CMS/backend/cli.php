<?php
declare(strict_types=1);

// Command-line tasks. Run from the backend folder (locally, or in cPanel › Terminal):
//
//   php cli.php migrate                         create or update the database tables
//   php cli.php create-admin <email> "<name>"   create an administrator (asks for the password)
//   php cli.php import <seed.json>              import content (replaces entries with the same ID)
//   php cli.php publish                         rewrite the website data files (publish_dirs)
//   php cli.php export <folder>                 write all website data files into a folder
//   php cli.php clear-rate-limits               unblock sign-in and website forms

use Cms\Auth\Auth;
use Cms\Content\Collections;
use Cms\Content\Exporter;
use Cms\Core\Db;
use Cms\Core\Migrator;
use Cms\Support\Services;

if (PHP_SAPI !== 'cli') exit(1);

$config = require __DIR__ . '/bootstrap.php';
$services = new Services($config);
$db = $services->db;
[, $command] = $argv + [null, ''];

function promptHidden(string $label): string
{
    fwrite(STDOUT, $label);
    if (DIRECTORY_SEPARATOR === '/') system('stty -echo');
    $value = trim((string)fgets(STDIN));
    if (DIRECTORY_SEPARATOR === '/') system('stty echo');
    fwrite(STDOUT, PHP_EOL);
    return $value;
}

function reportPublish(array $result): void
{
    foreach ($result['written'] as $file) echo "  updated website file $file\n";
    foreach ($result['problems'] as $problem) echo "  PROBLEM: $problem\n";
    if (!$result['written'] && !$result['problems']) echo "  Website files are up to date.\n";
}

switch ($command) {
    case 'migrate':
        Migrator::run($db);
        echo "Database is up to date.\n";
        break;

    case 'create-admin':
        Migrator::run($db);
        $email = strtolower(trim($argv[2] ?? ''));
        $name = $argv[3] ?? 'Administrator';
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) exit("Usage: php cli.php create-admin <email> \"<name>\"\n");
        $password = getenv('CMS_ADMIN_PASSWORD') ?: promptHidden('Password (min. 10 characters, letters and numbers): ');
        Auth::validatePassword($password);
        $now = Db::now();
        $row = ['name' => $name, 'password_hash' => password_hash($password, PASSWORD_DEFAULT), 'role' => 'admin',
            'sites' => implode(',', Auth::SITES), 'active' => 1, 'updated_at' => $now];
        $existing = $db->value('SELECT id FROM users WHERE email = ?', [$email]);
        if ($existing) $db->update('users', (int)$existing, $row);
        else $db->insert('users', $row + ['email' => $email, 'created_at' => $now]);
        echo ($existing ? 'Updated' : 'Created') . " administrator $email\n";
        break;

    case 'import':
        // Seed format: {"<collection>": [{"slug": "...", "data": {...}}, ...], ...}. Imported entries are published.
        Migrator::run($db);
        $seed = json_decode((string)@file_get_contents($argv[2] ?? ''), true);
        if (!is_array($seed)) exit('Cannot read seed file: ' . ($argv[2] ?? '(none)') . "\n");
        $collections = $services->collections;
        $db->transaction(function (Db $db) use ($seed, $collections) {
            foreach ($seed as $key => $items) {
                $col = $collections->get($key);
                foreach (array_values($items) as $i => $item) {
                    $data = $collections->clean($col, $item['data']);
                    $slug = $collections->resolveSlug($col, $item['slug'] ?? null, $data);
                    $json = Collections::encode($data);
                    $now = Db::now();
                    $db->exec('DELETE FROM revisions WHERE entry_id IN (SELECT id FROM entries WHERE collection = ? AND slug = ?)', [$key, $slug]);
                    $db->exec('DELETE FROM entries WHERE collection = ? AND slug = ?', [$key, $slug]);
                    $id = $db->insert('entries', ['collection' => $key, 'slug' => $slug, 'data' => $json, 'published_data' => $json,
                        'published_at' => $now, 'sort' => ($i + 1) * 10, 'created_at' => $now, 'updated_at' => $now]);
                    $db->insert('revisions', ['entry_id' => $id, 'data' => $json, 'note' => 'Imported', 'created_at' => $now]);
                }
                printf("  %-24s %d entries\n", $key, count($items));
            }
        });
        echo "Import finished.\n";
        reportPublish($services->publisher->publishAll());
        break;

    case 'publish':
        reportPublish($services->publisher->publishAll());
        break;

    case 'clear-rate-limits':
        // Unblocks sign-in and website forms, e.g. for an office whose shared IP hit the limit.
        $removed = $db->exec('DELETE FROM rate_limits');
        echo "Cleared $removed rate-limit records.\n";
        break;

    case 'export':
        $dir = rtrim($argv[2] ?? '', '/\\');
        if ($dir === '') exit("Usage: php cli.php export <folder>\n");
        $exporter = new Exporter($services->collections);
        foreach (Exporter::FILES as $site => $files) {
            if (!is_dir("$dir/$site")) mkdir("$dir/$site", 0775, true);
            foreach ($files as $file) {
                [$body] = $exporter->render($site, $file);
                file_put_contents("$dir/$site/$file", $body);
                echo "  $site/$file\n";
            }
        }
        break;

    default:
        echo "Commands: migrate | create-admin <email> \"<name>\" | import <seed.json> | publish | export <folder>\n";
        exit($command === '' ? 0 : 1);
}
