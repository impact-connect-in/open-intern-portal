<?php
/**
 * Plugin Name: Impact Connect Intern Portal
 * Description: An internship module for organisations: interns apply, log work, colleges and admins review, certificates are issued. Use the shortcode [icip_intern_portal].
 * Version: 0.1.0
 * Requires at least: 6.2
 * Requires PHP: 7.4
 * License: GPL-3.0
 * License URI: https://www.gnu.org/licenses/gpl-3.0.html
 * Text Domain: impact-connect-intern-portal
 */
if ( ! defined( 'ABSPATH' ) ) { exit; }

define( 'ICIP_VERSION', '0.1.0' );
define( 'ICIP_DIR', plugin_dir_path( __FILE__ ) );
define( 'ICIP_URL', plugin_dir_url( __FILE__ ) );

require_once ICIP_DIR . 'includes/class-icip-db.php';
require_once ICIP_DIR . 'includes/class-icip-content.php';
require_once ICIP_DIR . 'includes/class-icip-settings.php';
require_once ICIP_DIR . 'includes/class-icip-rest.php';
require_once ICIP_DIR . 'includes/class-icip-shortcode.php';

register_activation_hook( __FILE__, array( 'ICIP_DB', 'install' ) );

add_action( 'plugins_loaded', function () {
	ICIP_Settings::init();
	ICIP_Shortcode::init();
	ICIP_Rest::init();
} );
