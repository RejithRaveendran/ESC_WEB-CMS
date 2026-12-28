<?php
declare(strict_types=1);

namespace Cms\Auth;

use Cms\Core\Db;
use Cms\Http\HttpError;

/** Counts events per key in a time window (failed sign-ins, website form posts). */
final class RateLimit
{
    /** Throws 429 when the key already has $max events in the window. Records nothing. */
    public static function check(Db $db, string $key, int $max, int $windowSeconds, string $message): void
    {
        $since = gmdate('Y-m-d H:i:s', time() - $windowSeconds);
        $count = (int)$db->value('SELECT COUNT(*) FROM rate_limits WHERE k = ? AND created_at > ?', [$key, $since]);
        if ($count >= $max) throw new HttpError(429, $message);
    }

    /** Records one event for the key. */
    public static function record(Db $db, string $key): void
    {
        $db->insert('rate_limits', ['k' => $key, 'created_at' => Db::now()]);
        if (random_int(1, 50) === 1) {
            $db->exec('DELETE FROM rate_limits WHERE created_at < ?', [gmdate('Y-m-d H:i:s', time() - 86400)]);
        }
    }

    /** check() and record() in one step: every call counts. */
    public static function hit(Db $db, string $key, int $max, int $windowSeconds, string $message): void
    {
        self::check($db, $key, $max, $windowSeconds, $message);
        self::record($db, $key);
    }

    public static function clear(Db $db, string $key): void
    {
        $db->exec('DELETE FROM rate_limits WHERE k = ?', [$key]);
    }
}
