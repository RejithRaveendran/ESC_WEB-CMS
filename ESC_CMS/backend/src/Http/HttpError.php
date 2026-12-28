<?php
declare(strict_types=1);

namespace Cms\Http;

/** An error that is sent to the client as JSON with the given HTTP status. */
final class HttpError extends \Exception
{
    public function __construct(public int $status, string $message, public array $extra = [])
    {
        parent::__construct($message);
    }

    /** 422 with per-field messages, e.g. ['email' => 'Required']. */
    public static function fields(array $fields, string $message = 'Please correct the highlighted fields'): self
    {
        return new self(422, $message, ['fields' => $fields]);
    }
}
