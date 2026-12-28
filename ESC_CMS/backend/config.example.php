<?php
// Copy this file to config.local.php on the server and fill in the values.
// config.local.php must never be committed to git.
return [
    'env' => 'production',

    'db' => [
        'driver' => 'mysql',
        'host'   => 'localhost',
        'port'   => 3306,
        'name'   => 'cpaneluser_esccms',   // created in cPanel > MySQL Database Wizard
        'user'   => 'cpaneluser_esccms',
        'pass'   => 'CHANGE-ME',
    ],

    'public_url' => 'https://admin.esc-ind.com',

    // Where the CMS writes the website data files when something is published.
    // Both sites are on the same BigRock account, so these are plain folders.
    'publish_dirs' => [
        'esc'  => '/home/CPANELUSER/public_html/cms-data',
        'dvgw' => '/home/CPANELUSER/dvgw.esc-ind.com/content',
    ],

    // Absolute path of the uploads folder inside the admin subdomain's document root.
    'upload_dir' => '/home/CPANELUSER/admin.esc-ind.com/uploads',

    'site_urls' => [
        'esc'  => 'https://www.esc-ind.com/',
        'dvgw' => 'https://dvgw.esc-ind.com/',
    ],

    'cors_origins' => [
        'https://www.esc-ind.com',
        'https://esc-ind.com',
        'https://dvgw.esc-ind.com',
    ],

    'secure_cookies' => true,
];
