<?php
// phpcs:disable WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.NotPrepared -- table cleanup on uninstall.
if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) { exit; }
// Data is kept on uninstall unless OIP_DELETE_DATA is set to true in wp-config.php.
if ( defined( 'OIP_DELETE_DATA' ) && OIP_DELETE_DATA ) {
	global $wpdb;
	$wpdb->query( $wpdb->prepare( 'DROP TABLE IF EXISTS %i', $wpdb->prefix . 'oip_records' ) );
	$wpdb->query( $wpdb->prepare( 'DROP TABLE IF EXISTS %i', $wpdb->prefix . 'oip_auth' ) );
	delete_option( 'oip_settings' ); delete_option( 'oip_cert_n' );
}
