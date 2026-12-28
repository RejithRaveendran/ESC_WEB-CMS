<?php
declare(strict_types=1);

namespace Cms\Controllers;

use Cms\Content\Collections;
use Cms\Core\Db;
use Cms\Http\HttpError;
use Cms\Http\Request;

/** The media library: upload, describe and delete images, videos and PDFs. */
final class MediaController extends Controller
{
    /** Allowed types, detected from the file contents (never from the file name). */
    private const TYPES = [
        'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif',
        'video/mp4' => 'mp4', 'application/pdf' => 'pdf',
    ];

    public function list(Request $req): array
    {
        $this->auth->require();
        $search = trim((string)($req->query['q'] ?? ''));
        $rows = $search === ''
            ? $this->db->all('SELECT * FROM media ORDER BY id DESC LIMIT 500')
            : $this->db->all('SELECT * FROM media WHERE original_name LIKE ? OR alt_en LIKE ? OR alt_de LIKE ? ORDER BY id DESC LIMIT 500', array_fill(0, 3, "%$search%"));
        return ['items' => array_map([$this, 'present'], $rows)];
    }

    public function upload(Request $req): array
    {
        $user = $this->auth->require();
        $maxMb = $this->s->config['max_upload_mb'];
        $f = $_FILES['file'] ?? null;
        if (!$f || !is_array($f) || is_array($f['error'])) throw new HttpError(400, 'No file received');
        if (in_array($f['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) throw new HttpError(413, 'File is too large');
        if ($f['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) throw new HttpError(400, 'Upload failed');
        if ($f['size'] > $maxMb * 1024 * 1024) throw new HttpError(413, "File is larger than $maxMb MB");

        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']) ?: '';
        if (!isset(self::TYPES[$mime])) throw new HttpError(415, 'Only JPG, PNG, WebP, GIF, MP4 and PDF files are allowed');
        $width = $height = null;
        if (str_starts_with($mime, 'image/')) {
            $info = @getimagesize($f['tmp_name']);
            if (!$info) throw new HttpError(415, 'The image file is damaged');
            [$width, $height] = $info;
        }

        // Stored as uploads/YYYY/MM/<name>-<random>.<ext>
        $folder = gmdate('Y/m');
        $root = rtrim($this->s->config['upload_dir'], '/\\');
        if (!is_dir("$root/$folder") && !mkdir("$root/$folder", 0755, true)) throw new HttpError(500, 'Cannot create upload folder');
        $base = substr(Collections::slugify(pathinfo((string)$f['name'], PATHINFO_FILENAME)), 0, 60);
        $file = "$folder/$base-" . bin2hex(random_bytes(4)) . '.' . self::TYPES[$mime];
        if (!move_uploaded_file($f['tmp_name'], "$root/$file")) throw new HttpError(500, 'Could not store the file');

        $url = rtrim($this->s->config['public_url'], '/') . rtrim($this->s->config['upload_path'], '/') . '/' . $file;
        $id = $this->db->insert('media', [
            'file' => $file, 'url' => $url, 'original_name' => mb_substr((string)$f['name'], 0, 180), 'mime' => $mime,
            'size' => (int)$f['size'], 'width' => $width, 'height' => $height, 'alt_en' => '', 'alt_de' => '',
            'uploaded_by' => $user['id'], 'created_at' => Db::now(),
        ]);
        $this->s->audit->record('uploaded', $req, null, $id, $f['name']);
        return ['item' => $this->present($this->find($id))];
    }

    public function update(Request $req): array
    {
        $this->auth->require();
        $m = $this->find($req->intParam('id'));
        $body = $req->json();
        $this->db->update('media', (int)$m['id'], [
            'alt_en' => mb_substr((string)($body['altEn'] ?? $m['alt_en']), 0, 180),
            'alt_de' => mb_substr((string)($body['altDe'] ?? $m['alt_de']), 0, 180),
        ]);
        return ['item' => $this->present($this->find((int)$m['id']))];
    }

    /** Refuses (409) while the file is used by any entry, unless ?force=1. */
    public function delete(Request $req): array
    {
        $user = $this->auth->require();
        if ($user['role'] === 'editor') throw new HttpError(403, 'Only publishers and administrators can delete files');
        $m = $this->find($req->intParam('id'));

        $needle = '%' . $m['file'] . '%';
        $usedBy = $this->db->all('SELECT collection, slug, data FROM entries WHERE data LIKE ? OR published_data LIKE ?', [$needle, $needle]);
        if ($usedBy && empty($req->query['force'])) {
            $where = array_map(function ($e) {
                $col = $this->collections->all[$e['collection']] ?? null;
                return ($col['label'] ?? $e['collection']) . ' › ' . ($col ? $this->collections->titleOf($col, Collections::decode($e['data']), $e['slug']) : $e['slug']);
            }, $usedBy);
            throw new HttpError(409, 'This file is still used on the website', ['usedIn' => $where]);
        }
        $path = rtrim($this->s->config['upload_dir'], '/\\') . '/' . $m['file'];
        if (is_file($path)) unlink($path);
        $this->db->exec('DELETE FROM media WHERE id = ?', [$m['id']]);
        $this->s->audit->record('deleted_file', $req, null, (int)$m['id'], $m['original_name']);
        return ['ok' => true];
    }

    private function find(int $id): array
    {
        $m = $this->db->one('SELECT * FROM media WHERE id = ?', [$id]);
        if (!$m) throw new HttpError(404, 'File not found');
        return $m;
    }

    private function present(array $m): array
    {
        return [
            'id' => (int)$m['id'], 'url' => $m['url'], 'file' => $m['file'], 'name' => $m['original_name'], 'mime' => $m['mime'],
            'size' => (int)$m['size'], 'width' => $m['width'] ? (int)$m['width'] : null, 'height' => $m['height'] ? (int)$m['height'] : null,
            'altEn' => $m['alt_en'], 'altDe' => $m['alt_de'], 'createdAt' => $m['created_at'],
        ];
    }
}
