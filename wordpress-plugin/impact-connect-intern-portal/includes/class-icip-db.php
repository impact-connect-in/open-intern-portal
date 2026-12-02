<?php
// phpcs:disable WordPress.DB.DirectDatabaseQuery -- the plugin stores its own records in its own custom tables; there is no core API for that.
if ( ! defined( 'ABSPATH' ) ) { exit; }

class ICIP_DB {
	public static function t( $name ) { global $wpdb; return $wpdb->prefix . 'icip_' . $name; }

	public static function install() {
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		$c = $wpdb->get_charset_collate();
		dbDelta( "CREATE TABLE " . self::t( 'records' ) . " (
			id varchar(40) NOT NULL,
			kind varchar(12) NOT NULL,
			email varchar(190) NOT NULL DEFAULT '',
			college_id varchar(40) NOT NULL DEFAULT '',
			data longtext NOT NULL,
			created datetime NOT NULL,
			PRIMARY KEY  (id),
			KEY kind_email (kind,email),
			KEY college_id (college_id)
		) $c;" );
		dbDelta( "CREATE TABLE " . self::t( 'auth' ) . " (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			kind varchar(8) NOT NULL,
			hash char(64) NOT NULL,
			email varchar(190) NOT NULL,
			role varchar(10) NOT NULL,
			ref varchar(40) NOT NULL DEFAULT '',
			tries int(11) NOT NULL DEFAULT 0,
			expires datetime NOT NULL,
			PRIMARY KEY  (id),
			KEY hash (hash)
		) $c;" );
	}

	public static function uid( $prefix ) { return $prefix . strtoupper( wp_generate_password( 8, false ) ); }

	public static function put( $id, $kind, $email, $college_id, array $data, $new = false ) {
		global $wpdb;
		$row = array( 'id' => $id, 'kind' => $kind, 'email' => strtolower( $email ), 'college_id' => $college_id, 'data' => wp_json_encode( $data ) );
		if ( $new ) { $row['created'] = current_time( 'mysql', true ); $wpdb->insert( self::t( 'records' ), $row ); }
		else { unset( $row['id'] ); $wpdb->update( self::t( 'records' ), $row, array( 'id' => $id ) ); }
	}

	public static function get( $id ) {
		global $wpdb;
		$r = $wpdb->get_row( $wpdb->prepare( 'SELECT * FROM %i WHERE id=%s', self::t( 'records' ), $id ), ARRAY_A );
		return $r ? self::row( $r ) : null;
	}

	public static function find( $kind, $email = null, $college_id = null ) {
		global $wpdb;
		$t = self::t( 'records' ); $em = null === $email ? '' : strtolower( $email );
		if ( null !== $email && null !== $college_id ) { $q = $wpdb->prepare( 'SELECT * FROM %i WHERE kind=%s AND email=%s AND college_id=%s ORDER BY created ASC LIMIT 2000', $t, $kind, $em, $college_id ); }
		elseif ( null !== $email ) { $q = $wpdb->prepare( 'SELECT * FROM %i WHERE kind=%s AND email=%s ORDER BY created ASC LIMIT 2000', $t, $kind, $em ); }
		elseif ( null !== $college_id ) { $q = $wpdb->prepare( 'SELECT * FROM %i WHERE kind=%s AND college_id=%s ORDER BY created ASC LIMIT 2000', $t, $kind, $college_id ); }
		else { $q = $wpdb->prepare( 'SELECT * FROM %i WHERE kind=%s ORDER BY created ASC LIMIT 2000', $t, $kind ); }
		return array_map( array( __CLASS__, 'row' ), $wpdb->get_results( $q, ARRAY_A ) ); // phpcs:ignore WordPress.DB.PreparedSQL.NotPrepared,PluginCheck.Security.DirectDB.UnescapedDBParameter -- $q is built by $wpdb->prepare() above.
	}

	private static function row( $r ) { $d = json_decode( $r['data'], true ); if ( ! is_array( $d ) ) { $d = array(); } $d['id'] = $r['id']; return $d; }
}
