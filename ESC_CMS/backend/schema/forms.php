<?php
// ============================================================================
// Website forms that post into the Content Studio inbox.
//
// Public endpoint: POST /api/public/forms/{site}/{form}  (JSON body)
// Only the fields listed here are stored. Every form also accepts a hidden
// "website" field as a spam trap: real visitors never fill it in.
//
// Field rules: required, type (email), min, max (characters), pattern (regex),
//              options (allowed values), default, message (custom error text)
// ============================================================================

return [
    'esc' => [
        'contact' => [
            'label' => 'Contact enquiry',
            'referencePrefix' => 'ESC',
            'titleFields' => ['name', 'company'],
            'fields' => [
                'name'     => ['label' => 'Full name', 'required' => true, 'min' => 2, 'max' => 120, 'message' => 'Please enter your name'],
                'email'    => ['label' => 'E-mail', 'required' => true, 'type' => 'email', 'max' => 200, 'message' => 'Please enter a valid e-mail address'],
                'company'  => ['label' => 'Organisation', 'max' => 200],
                'interest' => ['label' => 'Area of interest', 'max' => 120],
                'message'  => ['label' => 'Message', 'required' => true, 'min' => 2, 'max' => 5000, 'message' => 'Please enter your message'],
                'language' => ['label' => 'Website language', 'options' => ['en', 'de'], 'default' => 'en'],
            ],
        ],
    ],

    'dvgw' => [
        'inquiry' => [
            'label' => 'Certification inquiry',
            'referencePrefix' => 'DVGW',
            'titleFields' => ['companyName', 'contactPerson'],
            'fields' => [
                'kind'                => ['label' => 'Request', 'options' => ['consultation', 'assessment'], 'default' => 'consultation'],
                'companyName'         => ['label' => 'Company', 'required' => true, 'min' => 2, 'max' => 200, 'message' => 'Please enter your company name'],
                'contactPerson'       => ['label' => 'Contact person', 'required' => true, 'min' => 2, 'max' => 120, 'message' => 'Please enter a contact person'],
                'designation'         => ['label' => 'Designation', 'max' => 120],
                'email'               => ['label' => 'E-mail', 'required' => true, 'type' => 'email', 'max' => 200, 'message' => 'Please enter a valid e-mail address'],
                'mobile'              => ['label' => 'Mobile', 'required' => true, 'pattern' => '/^[+\d][\d\s()-]{6,20}$/', 'message' => 'Please enter a valid mobile number'],
                'productCategory'     => ['label' => 'Product category', 'max' => 80],
                'sector'              => ['label' => 'Sector', 'max' => 120],
                'certificationStatus' => ['label' => 'Certification status', 'max' => 120],
                'targetMarket'        => ['label' => 'Target market', 'max' => 120],
                'message'             => ['label' => 'Message', 'max' => 4000],
            ],
        ],
    ],
];
