<?php
declare(strict_types=1);

namespace Cms\Content;

/**
 * Writes the published content into the websites' own folders, so the sites
 * read plain static files and never depend on the CMS being online.
 *
 * Both websites live on the same BigRock account, so this is a local file write:
 *   ESC  → public_html/cms-data/   (articles.js, tech-lab-data.js, careers-jobs.js)
 *   DVGW → dvgw docroot/content/   (site.json, categories.json, resources.json, credits.json)
 */
final class Publisher
{
    public function __construct(private Collections $collections, private array $dirs)
    {
    }

    /** Sites whose files depend on this collection. */
    public function sitesFor(string $collection): array
    {
        $site = $this->collections->get($collection)['site'];
        return $site === 'shared' ? ['esc', 'dvgw'] : [$site];
    }

    /**
     * Regenerates the files of the given sites.
     * @return array{written: string[], problems: string[]}
     */
    public function publish(array $sites): array
    {
        $written = [];
        $problems = [];
        $exporter = new Exporter($this->collections);
        foreach ($sites as $site) {
            $dir = rtrim((string)($this->dirs[$site] ?? ''), '/\\');
            if ($dir === '') continue; // not configured (e.g. a site hosted elsewhere)
            if (!is_dir($dir) && !@mkdir($dir, 0755, true)) {
                $problems[] = "Cannot create folder for the $site website";
                continue;
            }
            // Browsers must re-check these files so visitors see new content straight away.
            if (!is_file("$dir/.htaccess")) {
                @file_put_contents("$dir/.htaccess", "# Written by ESC Content Studio\n<IfModule mod_headers.c>\n  Header set Cache-Control \"no-cache\"\n</IfModule>\n");
            }
            foreach (Exporter::FILES[$site] as $file) {
                try {
                    [$body] = $exporter->render($site, $file);
                    $path = "$dir/$file";
                    if (is_file($path) && file_get_contents($path) === $body) continue;
                    $tmp = $path . '.tmp-' . bin2hex(random_bytes(4));
                    if (file_put_contents($tmp, $body, LOCK_EX) === false || !@rename($tmp, $path)) {
                        @unlink($tmp);
                        throw new \RuntimeException('write failed');
                    }
                    $written[] = "$site/$file";
                } catch (\Throwable $e) {
                    error_log("[esc-cms] publishing $site/$file failed: " . $e->getMessage());
                    $problems[] = "Could not update $file on the $site website";
                }
            }
        }
        return ['written' => $written, 'problems' => $problems];
    }

    public function publishAll(): array
    {
        return $this->publish(array_keys(Exporter::FILES));
    }
}
