# Impact Connect Intern Portal: install guide

A free internship module for WordPress. Interns apply and log work, colleges and admins review and comment, certificates are issued. No WordPress users are created. Logins use an email code.

## Install
1. WordPress admin: Plugins > Add New > Upload Plugin. Choose `impact-connect-intern-portal.zip`, Install, Activate.
2. Settings > Intern Portal. Set organisation name, short name, support email and admin emails (one per line). Admins log in with these emails.
3. Click "Send test mail to me". If it fails, install an SMTP plugin and set a proper From address, then test again.
4. Create a page and add the shortcode `[icip_intern_portal]`. Open it.

## First run
1. Admin tab: log in with an admin email. You get a 6 digit code by email.
2. Colleges: add a college. The College ID goes to the college emails.
3. The college logs in with email + College ID, approves the agreement, adds students (or students apply on the form).
4. Admin approves, allocates work. The intern signs the agreement, finishes the short course, logs work daily.
5. Reviews by college and admin, then the intern sends the project report. After approval the admin issues the certificate.

## Mail
All mails use WordPress mail (wp_mail). The sender is your site mail setting. The Settings page shows sent and failed counts. "Sent" means WordPress accepted it. Inbox delivery depends on your mail setup (SMTP, SPF, DKIM).

## Privacy and removal
Data is stored in two tables (`icip_records`, `icip_auth`). Deleting the plugin keeps data unless `define('ICIP_DELETE_DATA', true);` is in wp-config.php.
