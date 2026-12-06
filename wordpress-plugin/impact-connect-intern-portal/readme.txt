=== Impact Connect Intern Portal ===
Contributors: silasantosh
Tags: internship, interns, students, certificates, nonprofit
Requires at least: 6.2
Tested up to: 7.1
Requires PHP: 7.4
Stable tag: 0.1.0
License: GPL-3.0
License URI: https://www.gnu.org/licenses/gpl-3.0.html

A free internship module: interns apply and log daily work, colleges and admins review, and certificates are issued. Logins use an email code.

== Description ==

Impact Connect Intern Portal gives any organisation a simple internship desk inside WordPress. Put one shortcode on a page and three groups of people each get their own screen:

* **Interns** apply, sign the student agreement, take a short orientation course, log hours and work with a proof link, and send a project report.
* **Colleges** log in with their email and a College ID, approve the agreement, add students, comment on daily work, review the intern and add marks.
* **Admins** approve applications, allocate work, comment, review, approve the report and issue a certificate.

Features:

* No WordPress user accounts are created. Logins use a 6 digit code sent by email.
* Counters (hours, days logged, days since start, credits) are computed from real entries.
* Light and dark mode, built for phone screens.
* Configurable apply form, handbook link, agreement text, hours per credit and target hours.
* All mail goes through WordPress mail. A "Send test mail" button and a sent/failed counter are on the settings page.
* Your data stays in two tables in your own database. Nothing is sent to any outside service except the emails you send through your own WordPress mail setup.

Sample people and data only appear if you switch on demo mode.

== Installation ==

1. Upload the plugin zip in Plugins > Add New > Upload Plugin, then activate it.
2. Open Settings > Intern Portal. Set your organisation name, support email and admin emails (one per line).
3. Click "Send test mail to me". If it fails, install an SMTP plugin and set a proper From address.
4. Add the shortcode `[icip_intern_portal]` to a page and open it.
5. Log in as admin with one of the admin emails, add a college, and share its College ID.

== Frequently Asked Questions ==

= Does it create WordPress users? =
No. Interns, colleges and admins log in on the portal page with an emailed code. WordPress login is not touched.

= Why does the login code not arrive? =
The plugin uses WordPress mail. Check the test mail on the settings page, your spam folder, and your SMTP, SPF and DKIM setup.

= Is data deleted when I remove the plugin? =
No, unless you add `define( 'ICIP_DELETE_DATA', true );` to wp-config.php before deleting the plugin.

= Does it call any outside service? =
No. It loads no remote scripts, fonts or images. The apply form only has plain help links that the person can choose to click.

== Source code ==

The full, human-readable source is public: https://github.com/impact-connect-in/open-intern-portal (the front-end is in `standalone/app`, the WordPress plugin in `wordpress-plugin`). `assets/portal.js` is not minified or compiled by any tool. It is the plain `prelude.js` and `portal.src.js` files from that repository joined into one file (`node standalone/build.mjs`). It uses no third-party libraries.

== Screenshots ==

1. Login page (light).
2. Intern home with counters (dark).
3. Admin intern desk.
4. College screen with students.
5. Settings page with mail test.

== Changelog ==

= 0.1.0 =
* First release.
* Name and prefix are `icip` / Impact Connect Intern Portal.

== Upgrade Notice ==

= 0.1.0 =
First release.
