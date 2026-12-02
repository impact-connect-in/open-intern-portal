<?php
/**
 * Plugin Name: Open Intern Portal
 * Description: An internship module for organisations: interns apply, log work, colleges and admins review, certificates are issued. Use the shortcode [intern_portal].
 * Version: 0.1.0
 * Requires at least: 6.2
 * Requires PHP: 7.4
 * License: MIT
 * License URI: https://opensource.org/licenses/MIT
 * Text Domain: open-intern-portal
 */
if ( ! defined( 'ABSPATH' ) ) { exit; }

define( 'OIP_VERSION', '0.1.0' );
define( 'OIP_DIR', plugin_dir_path( __FILE__ ) );
define( 'OIP_URL', plugin_dir_url( __FILE__ ) );

require_once OIP_DIR . 'includes/class-oip-db.php';
require_once OIP_DIR . 'includes/class-oip-content.php';
require_once OIP_DIR . 'includes/class-oip-settings.php';
require_once OIP_DIR . 'includes/class-oip-rest.php';
require_once OIP_DIR . 'includes/class-oip-shortcode.php';

register_activation_hook( __FILE__, array( 'OIP_DB', 'install' ) );

add_action( 'plugins_loaded', function () {
	OIP_Settings::init();
	OIP_Shortcode::init();
	OIP_Rest::init();
} );
