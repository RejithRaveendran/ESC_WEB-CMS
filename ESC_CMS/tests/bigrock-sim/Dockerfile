# A stand-in for the BigRock cPanel server: Apache 2.4 + PHP 8.3 with .htaccess support,
# and the same folder layout as the hosting account (/home/cpuser/...).
FROM php:8.3-apache

RUN docker-php-ext-install pdo_mysql \
 && a2enmod rewrite headers \
 && printf 'upload_max_filesize = 25M\npost_max_size = 30M\n' > /usr/local/etc/php/conf.d/uploads.ini

COPY vhosts.conf /etc/apache2/sites-available/000-default.conf
RUN printf 'Listen 8180\nListen 8181\nListen 8182\n' > /etc/apache2/ports.conf \
 && mkdir -p /home/cpuser/admin.esc-ind.com /home/cpuser/public_html /home/cpuser/dvgw.esc-ind.com /home/cpuser/esc_cms_backend \
 && chown -R www-data:www-data /home/cpuser
