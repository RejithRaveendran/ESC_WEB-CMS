<?php
declare(strict_types=1);

namespace Cms\Forms;

use Cms\Http\HttpError;

/** The website forms defined in schema/forms.php, and validation of what visitors send. */
final class FormRegistry
{
    public function __construct(private array $forms)
    {
    }

    public function get(string $site, string $form): array
    {
        $def = $this->forms[$site][$form] ?? null;
        if (!$def) throw new HttpError(404, 'Unknown form');
        return $def;
    }

    /** Definitions for the admin inbox (labels only). */
    public function describe(): array
    {
        $out = [];
        foreach ($this->forms as $site => $forms) {
            foreach ($forms as $key => $f) {
                $out[$site][$key] = [
                    'label' => $f['label'],
                    'titleFields' => $f['titleFields'] ?? [],
                    'fields' => array_map(fn($d) => $d['label'], $f['fields']),
                ];
            }
        }
        return $out;
    }

    /**
     * Returns only the defined fields, trimmed and checked.
     * Throws 422 with a message per field.
     */
    public function validate(array $def, array $input): array
    {
        $clean = [];
        $errors = [];
        foreach ($def['fields'] as $name => $rule) {
            $raw = $input[$name] ?? null;
            $value = is_scalar($raw) ? trim((string)$raw) : '';
            if ($value === '' && isset($rule['default'])) $value = $rule['default'];
            $message = $rule['message'] ?? ($rule['label'] . ' is not valid');

            if ($value === '') {
                if (!empty($rule['required'])) $errors[$name] = $rule['message'] ?? ($rule['label'] . ' is required');
                $clean[$name] = '';
                continue;
            }
            $len = mb_strlen($value);
            $ok = (!isset($rule['min']) || $len >= $rule['min'])
                && (!isset($rule['max']) || $len <= $rule['max'])
                && (($rule['type'] ?? '') !== 'email' || filter_var($value, FILTER_VALIDATE_EMAIL))
                && (!isset($rule['pattern']) || preg_match($rule['pattern'], $value))
                && (!isset($rule['options']) || in_array($value, $rule['options'], true));
            if (!$ok) $errors[$name] = $message;
            $clean[$name] = $value;
        }
        if ($errors) throw HttpError::fields($errors);
        return $clean;
    }

    /** Human-friendly reference, e.g. DVGW-2026-00042. */
    public static function reference(array $def, int $id, string $createdAt): string
    {
        return ($def['referencePrefix'] ?? 'MSG') . '-' . substr($createdAt, 0, 4) . '-' . str_pad((string)$id, 5, '0', STR_PAD_LEFT);
    }
}
