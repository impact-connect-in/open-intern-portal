<?php
// phpcs:disable WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.NotPrepared -- table cleanup on uninstall.
if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) { exit; }
// Data is kept on uninstall unless ICIP_DELETE_DATA is set to true in wp-config.php.
if ( defined( 'ICIP_DELETE_DATA' ) && ICIP_DELETE_DATA ) {
	global $wpdb;
	$wpdb->query( $wpdb->prepare( 'DROP TABLE IF EXISTS %i', $wpdb->prefix . 'icip_records' ) );
	$wpdb->query( $wpdb->prepare( 'DROP TABLE IF EXISTS %i', $wpdb->prefix . 'icip_auth' ) );
	delete_option( 'icip_settings' ); delete_option( 'icip_cert_n' );
}
