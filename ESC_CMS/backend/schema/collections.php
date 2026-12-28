<?php
// ============================================================================
// Content model for both websites.
//
// Each collection belongs to one site ("esc", "dvgw" or "shared") and lists
// its fields. The admin UI builds its forms from this file and the API
// validates against it, so adding a field here is all that is needed.
//
// Field types: text, textarea, richtext, image, date, month, number, select,
//              boolean, tags, list, repeater, blocks
// "i18n" => true stores {"en": ..., "de": ...} and shows EN and DE side by side.
// ============================================================================

$t = fn(string $name, string $label, array $extra = []) => ['name' => $name, 'label' => $label, 'type' => 'text'] + $extra;
$ta = fn(string $name, string $label, array $extra = []) => ['name' => $name, 'label' => $label, 'type' => 'textarea'] + $extra;
$list = fn(string $name, string $label, array $extra = []) => ['name' => $name, 'label' => $label, 'type' => 'list'] + $extra;
$img = fn(string $name, string $label, array $extra = []) => ['name' => $name, 'label' => $label, 'type' => 'image'] + $extra;

return [
    // ------------------------------------------------------------------ SHARED
    'shared_company' => [
        'site' => 'shared', 'label' => 'Company details', 'singleton' => true,
        'description' => 'Used by both websites: name, address, phone and e-mail.',
        'fields' => [
            $t('name', 'Company name', ['required' => true]),
            $list('addressLines', 'Address (one line per row)'),
            $t('phone', 'Phone'),
            $t('email', 'E-mail'),
            $t('website', 'Main website URL'),
        ],
    ],
    'shared_team' => [
        'site' => 'shared', 'label' => 'Leadership & team', 'singular' => 'Person',
        'titleField' => 'name', 'sortable' => true,
        'fields' => [
            $t('name', 'Name', ['required' => true]),
            $t('role', 'Role / title', ['i18n' => true]),
            $img('photo', 'Photo'),
            $t('email', 'E-mail'),
            $t('phone', 'Phone'),
            $ta('bio', 'Short bio', ['i18n' => true]),
        ],
    ],
    'shared_offices' => [
        'site' => 'shared', 'label' => 'Offices', 'singular' => 'Office',
        'titleField' => 'name', 'sortable' => true,
        'fields' => [
            $t('name', 'Office name', ['i18n' => true, 'required' => true]),
            $t('country', 'Country', ['i18n' => true]),
            $list('addressLines', 'Address (one line per row)'),
            $t('phone', 'Phone'),
            $t('email', 'E-mail'),
            $t('mapUrl', 'Map link'),
            $img('image', 'Photo'),
        ],
    ],

    // --------------------------------------------------------------------- ESC
    'esc_news' => [
        'site' => 'esc', 'label' => 'News & insights', 'singular' => 'Article',
        'titleField' => 'title', 'orderBy' => 'date', 'export' => 'articles.js',
        'description' => 'Articles for the News page, the Company Insights page and the homepage. Newest first.',
        'slugHelp' => 'Used in links such as news.html?article=new-office. Lower-case letters, numbers and dashes.',
        'viewUrl' => ['site' => 'esc', 'path' => '{section}.html?article={slug}'],
        'fields' => [
            ['name' => 'section', 'label' => 'Shown on', 'type' => 'select', 'required' => true, 'options' => ['news', 'insights'],
                'optionLabels' => ['news' => 'News page', 'insights' => 'Company Insights page']],
            ['name' => 'date', 'label' => 'Date', 'type' => 'date', 'required' => true],
            $t('title', 'Title', ['i18n' => true, 'required' => true]),
            $t('label', 'Card label', ['i18n' => true, 'help' => 'Short topic shown on the card, e.g. "Partnership"']),
            $ta('summary', 'Card summary', ['i18n' => true, 'help' => 'One or two sentences shown on the cards']),
            $img('image', 'Image'),
            $t('tag', 'Article label', ['i18n' => true, 'help' => 'Shown above the title when the article is open, e.g. "News · Partnership"']),
            $t('author', 'Author', ['i18n' => true, 'help' => 'Shown on Company Insights articles']),
            ['name' => 'body', 'label' => 'Article text', 'type' => 'richtext', 'i18n' => true],
            ['name' => 'sample', 'label' => 'Placeholder article', 'type' => 'boolean', 'help' => 'Shows a "Sample" badge. Turn off once the final text is in.'],
        ],
    ],
    'esc_rd_projects' => [
        'site' => 'esc', 'label' => 'R&D projects', 'singular' => 'R&D project',
        'titleField' => 'title', 'sortable' => true, 'export' => 'tech-lab-data.js',
        'viewUrl' => ['site' => 'esc', 'path' => 'case-study.html?type=rd&id={slug}'],
        'fields' => [
            ['name' => 'date', 'label' => 'Project month', 'type' => 'month', 'help' => 'Leave empty until confirmed.'],
            $img('thumb', 'Thumbnail'),
            $img('img', 'Large image'),
            $t('title', 'Title', ['i18n' => true, 'required' => true]),
            $t('cat', 'Status / region label', ['i18n' => true, 'help' => 'e.g. "DEPLOYED · GERMANY"']),
            $ta('desc', 'Description', ['i18n' => true]),
            $list('features', 'Features', ['i18n' => true]),
        ],
    ],
    'esc_case_studies' => [
        'site' => 'esc', 'label' => 'Case studies', 'singular' => 'Case study',
        'titleField' => 'title', 'sortable' => true, 'export' => 'tech-lab-data.js',
        'viewUrl' => ['site' => 'esc', 'path' => 'case-study.html?id={slug}'],
        'fields' => [
            ['name' => 'date', 'label' => 'Project month', 'type' => 'month'],
            $t('num', 'Number', ['help' => 'Display number, e.g. "02"']),
            $img('thumb', 'Thumbnail'),
            $img('img', 'Large image'),
            $t('cat', 'Category', ['i18n' => true]),
            $t('title', 'Title', ['i18n' => true, 'required' => true]),
            $t('sub', 'Subtitle', ['i18n' => true]),
            $ta('desc', 'Short description', ['i18n' => true]),
            ['name' => 'tech', 'label' => 'Technologies', 'type' => 'tags'],
            $ta('challenge', 'Challenge', ['i18n' => true]),
            $ta('solution', 'Solution', ['i18n' => true]),
            $list('features', 'Features', ['i18n' => true]),
            $ta('benefits', 'Benefits', ['i18n' => true]),
            $t('status', 'Status', ['i18n' => true]),
        ],
    ],
    'esc_jobs' => [
        'site' => 'esc', 'label' => 'Job openings', 'singular' => 'Job',
        'titleField' => 'title', 'sortable' => true, 'export' => 'careers-jobs.js', 'slugField' => 'id',
        'viewUrl' => ['site' => 'esc', 'path' => 'careers.html'],
        'fields' => [
            ['name' => 'featured', 'label' => 'Featured', 'type' => 'boolean'],
            $t('title', 'Job title', ['i18n' => true, 'required' => true]),
            $t('dept', 'Department', ['i18n' => true]),
            $t('location', 'Location', ['i18n' => true]),
            $t('type', 'Employment type', ['i18n' => true]),
            $t('badge', 'Badge', ['i18n' => true]),
            $ta('summary', 'Summary', ['i18n' => true]),
            $list('responsibilities', 'Responsibilities', ['i18n' => true]),
            $list('requirements', 'Requirements', ['i18n' => true]),
        ],
    ],

    // -------------------------------------------------------------------- DVGW
    'dvgw_settings' => [
        'site' => 'dvgw', 'label' => 'Division settings', 'singleton' => true,
        'description' => 'Company name, address, phone and e-mail come from Shared › Company details.',
        'fields' => [
            $t('division', 'Division name'),
            $t('tagline', 'Tagline'),
            $t('mainSite', 'Link to main ESC website'),
        ],
    ],
    'dvgw_categories' => [
        'site' => 'dvgw', 'label' => 'Product categories', 'singular' => 'Category',
        'titleField' => 'name', 'sortable' => true, 'slugField' => 'slug', 'export' => 'categories.json',
        'fields' => [
            $t('name', 'Name', ['required' => true]),
            $img('image', 'Image'),
            $ta('summary', 'Summary'),
            $list('products', 'Products covered'),
            ['name' => 'standards', 'label' => 'Standards', 'type' => 'repeater', 'fields' => [
                $t('code', 'Code'), $t('title', 'Title'),
            ]],
            $list('testFocus', 'Test focus'),
            $list('extraDocuments', 'Extra documents'),
            $list('preparation', 'Preparation guide'),
            $list('mistakes', 'Common mistakes'),
            $t('timeline', 'Typical timeline'),
        ],
    ],
    'dvgw_common_documents' => [
        'site' => 'dvgw', 'label' => 'Common documents', 'singular' => 'Document',
        'titleField' => 'title', 'sortable' => true, 'slugField' => 'key', 'export' => 'categories.json',
        'fields' => [$t('title', 'Title', ['required' => true]), $ta('detail', 'Detail')],
    ],
    'dvgw_process' => [
        'site' => 'dvgw', 'label' => 'Process stages', 'singular' => 'Stage',
        'titleField' => 'title', 'sortable' => true, 'slugField' => 'key', 'export' => 'site.json',
        'fields' => [
            ['name' => 'n', 'label' => 'Stage number', 'type' => 'number'],
            $t('title', 'Title', ['required' => true]),
            $t('duration', 'Duration'),
            $ta('text', 'Description'),
            $list('deliverables', 'Deliverables'),
        ],
    ],
    'dvgw_services' => [
        'site' => 'dvgw', 'label' => 'Services', 'singular' => 'Service',
        'titleField' => 'title', 'sortable' => true, 'slugField' => 'key', 'export' => 'site.json',
        'fields' => [
            $t('icon', 'Icon name', ['help' => 'Lucide icon name, e.g. ClipboardCheck']),
            $t('title', 'Title', ['required' => true]),
            $ta('short', 'Short description'),
            $list('points', 'Key points'),
        ],
    ],
    'dvgw_industries' => [
        'site' => 'dvgw', 'label' => 'Industries', 'singular' => 'Industry',
        'titleField' => 'title', 'sortable' => true, 'slugField' => 'key', 'export' => 'site.json',
        'fields' => [$t('title', 'Title', ['required' => true]), $ta('text', 'Description')],
    ],
    'dvgw_faqs' => [
        'site' => 'dvgw', 'label' => 'FAQs', 'singular' => 'FAQ',
        'titleField' => 'q', 'sortable' => true, 'export' => 'site.json',
        'fields' => [
            $t('group', 'Group'),
            $t('q', 'Question', ['required' => true]),
            $ta('a', 'Answer'),
        ],
    ],
    'dvgw_timeline' => [
        'site' => 'dvgw', 'label' => 'Company timeline', 'singular' => 'Milestone',
        'titleField' => 'title', 'sortable' => true, 'export' => 'site.json',
        'fields' => [$t('label', 'Label / year'), $t('title', 'Title', ['required' => true]), $ta('text', 'Text')],
    ],
    'dvgw_resources' => [
        'site' => 'dvgw', 'label' => 'Resources', 'singular' => 'Resource',
        'titleField' => 'title', 'sortable' => true, 'slugField' => 'slug', 'export' => 'resources.json',
        'fields' => [
            ['name' => 'type', 'label' => 'Type', 'type' => 'select', 'options' => ['DVGW Article', 'German Standards', 'Certification Guide', 'Export Guide', 'Industry Update', 'White Paper', 'Success Story']],
            $t('title', 'Title', ['required' => true]),
            $ta('summary', 'Summary'),
            ['name' => 'date', 'label' => 'Date', 'type' => 'date'],
            ['name' => 'readMinutes', 'label' => 'Reading time (minutes)', 'type' => 'number'],
            ['name' => 'tags', 'label' => 'Tags', 'type' => 'tags'],
            ['name' => 'body', 'label' => 'Article body', 'type' => 'blocks'],
        ],
    ],
    'dvgw_credits' => [
        'site' => 'dvgw', 'label' => 'Image credits', 'singular' => 'Credit',
        'titleField' => 'file', 'sortable' => true, 'export' => 'credits.json',
        'fields' => [
            $t('file', 'File name', ['required' => true]),
            $t('author', 'Author'),
            $t('license', 'Licence'),
            $t('licenseUrl', 'Licence URL'),
            $t('source', 'Source URL'),
        ],
    ],
];
