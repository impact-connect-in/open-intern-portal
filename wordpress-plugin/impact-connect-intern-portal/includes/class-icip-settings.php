<?php
if ( ! defined( 'ABSPATH' ) ) { exit; }

class ICIP_Settings {
	const OPT = 'icip_settings';

	public static function defaults() {
		return array(
			'org_name'         => get_bloginfo( 'name' ),
			'org_short'        => '',
			'support_email'    => get_option( 'admin_email' ),
			'admin_emails'     => get_option( 'admin_email' ),
			'logo_url'         => '',
			'about'            => '',
			'programmes'       => '',
			'primary_color'    => '#0b6aa2',
			'theme'            => 'auto',
			'handbook_title'   => '',
			'handbook_line'    => '',
			'handbook_url'     => '',
			'agreement_text'   => '',
			'hours_per_credit' => 30,
			'target_hours'     => 90,
			'apply_fields'     => '',
			'demo_mode'        => 0,
		);
	}

	public static function get() { return wp_parse_args( get_option( self::OPT, array() ), self::defaults() ); }

	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_init', array( __CLASS__, 'register' ) );
		add_action( 'admin_post_icip_test_mail', array( __CLASS__, 'test_mail' ) );
	}

	public static function menu() {
		add_options_page( 'Intern Portal', 'Intern Portal', 'manage_options', 'impact-connect-intern-portal', array( __CLASS__, 'page' ) );
	}

	public static function register() {
		register_setting( 'icip', self::OPT, array( 'type' => 'array', 'sanitize_callback' => array( __CLASS__, 'sanitize' ) ) );
	}

	/** Clean the apply form field list: plain text for every string, https links only for URLs, numbers and booleans kept, depth and size capped. */
	private static function clean_fields( $v, $depth = 0 ) {
		if ( $depth > 4 ) { return null; }
		if ( is_array( $v ) ) {
			$o = array();
			foreach ( array_slice( $v, 0, 200, true ) as $k => $x ) {
				$k = is_int( $k ) ? $k : sanitize_text_field( (string) $k );
				$o[ $k ] = self::clean_fields( $x, $depth + 1 );
			}
			return $o;
		}
		if ( is_bool( $v ) || is_int( $v ) || is_float( $v ) || null === $v ) { return $v; }
		$v = (string) $v;
		if ( preg_match( '#^https?://#i', $v ) ) { return esc_url_raw( $v, array( 'https', 'http' ) ); }
		return mb_substr( sanitize_text_field( $v ), 0, 500 );
	}

	public static function sanitize( $in ) {
		$d = self::defaults(); $o = array();
		foreach ( array( 'org_name', 'org_short', 'handbook_title', 'handbook_line' ) as $k ) { $o[ $k ] = sanitize_text_field( $in[ $k ] ?? '' ); }
		foreach ( array( 'support_email' ) as $k ) { $o[ $k ] = sanitize_email( $in[ $k ] ?? '' ); }
		foreach ( array( 'logo_url', 'handbook_url' ) as $k ) { $o[ $k ] = esc_url_raw( $in[ $k ] ?? '' ); }
		foreach ( array( 'about', 'programmes', 'agreement_text' ) as $k ) { $o[ $k ] = sanitize_textarea_field( $in[ $k ] ?? '' ); }
		$o['admin_emails']     = implode( "\n", array_filter( array_map( 'sanitize_email', preg_split( '/[\s,]+/', (string) ( $in['admin_emails'] ?? '' ) ) ) ) );
		$col = sanitize_hex_color( $in['primary_color'] ?? '' );
		$o['primary_color']    = $col ? $col : $d['primary_color'];
		$o['theme']            = in_array( $in['theme'] ?? '', array( 'auto', 'light', 'dark' ), true ) ? $in['theme'] : 'auto';
		$o['hours_per_credit'] = max( 1, min( 100, (int) ( $in['hours_per_credit'] ?? 30 ) ) );
		$o['target_hours']     = max( 1, min( 1000, (int) ( $in['target_hours'] ?? 90 ) ) );
		$o['demo_mode']        = empty( $in['demo_mode'] ) ? 0 : 1;
		$fields = trim( (string) ( $in['apply_fields'] ?? '' ) );
		if ( '' !== $fields ) {
			$j = json_decode( wp_unslash( $fields ), true );
			if ( ! is_array( $j ) ) { $j = json_decode( $fields, true ); }
			if ( is_array( $j ) ) { $o['apply_fields'] = wp_json_encode( self::clean_fields( $j ) ); }
			else { add_settings_error( self::OPT, 'icip_fields', 'The apply form fields are not valid JSON, so they were not saved.' ); $o['apply_fields'] = (string) ( self::get()['apply_fields'] ); }
		} else { $o['apply_fields'] = ''; }
		return $o;
	}

	private static function row( $label, $name, $val, $type = 'text', $help = '' ) {
		$n = self::OPT . '[' . $name . ']';
		echo '<tr><th scope="row"><label for="' . esc_attr( $name ) . '">' . esc_html( $label ) . '</label></th><td>';
		if ( 'textarea' === $type ) { echo '<textarea class="large-text" rows="4" id="' . esc_attr( $name ) . '" name="' . esc_attr( $n ) . '">' . esc_textarea( $val ) . '</textarea>'; }
		elseif ( 'checkbox' === $type ) { echo '<label><input type="checkbox" id="' . esc_attr( $name ) . '" name="' . esc_attr( $n ) . '" value="1"' . checked( $val, 1, false ) . '> Yes</label>'; }
		else { echo '<input class="regular-text" type="' . esc_attr( $type ) . '" id="' . esc_attr( $name ) . '" name="' . esc_attr( $n ) . '" value="' . esc_attr( $val ) . '">'; }
		if ( $help ) { echo '<p class="description">' . esc_html( $help ) . '</p>'; }
		echo '</td></tr>';
	}

	public static function test_mail() {
		if ( ! current_user_can( 'manage_options' ) ) { wp_die( 'Not allowed.' ); }
		check_admin_referer( 'icip_test_mail' );
		$u = wp_get_current_user();
		$ok = ICIP_Rest::mail( $u->user_email, 'Intern Portal test mail', 'If you can read this, your site can send portal mails.' );
		wp_safe_redirect( add_query_arg( array( 'page' => 'impact-connect-intern-portal', 'icip_test' => $ok ? 'sent' : 'failed' ), admin_url( 'options-general.php' ) ) );
		exit;
	}

	public static function page() {
		if ( ! current_user_can( 'manage_options' ) ) { return; }
		$s = self::get();
		echo '<div class="wrap"><h1>Intern Portal</h1><p>Put <code>[icip_intern_portal]</code> on any page. Interns, colleges and admins log in there with an email code.</p>';
		settings_errors( self::OPT );
		$ms = get_option( 'icip_mail_stats', array( 'sent' => 0, 'failed' => 0, 'last_fail' => null ) );
		$icip_test = isset( $_GET['icip_test'] ) ? sanitize_key( wp_unslash( $_GET['icip_test'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- display only, no action is taken.
		if ( $icip_test ) { echo '<div class="notice ' . ( 'sent' === $icip_test ? 'notice-success' : 'notice-error' ) . '"><p>' . ( 'sent' === $icip_test ? 'Test mail handed to WordPress mail. Check your inbox and spam.' : 'WordPress could not send the test mail. Check your mail setup (SMTP plugin).' ) . '</p></div>'; }
		echo '<p id="icip-mailstat"><b>Mail:</b> ' . (int) $ms['sent'] . ' sent, ' . (int) $ms['failed'] . ' failed' . ( ! empty( $ms['last_fail'] ) ? '. Last failure ' . esc_html( $ms['last_fail']['at'] ) . ' UTC to ' . esc_html( $ms['last_fail']['to'] ) : '' ) . '. "Sent" means WordPress accepted it; inbox delivery depends on your site mail setup.</p>';
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '"><input type="hidden" name="action" value="icip_test_mail">'; wp_nonce_field( 'icip_test_mail' ); submit_button( 'Send test mail to me', 'secondary', 'submit', false ); echo '</form>';
		echo '<form method="post" action="options.php">'; settings_fields( 'icip' );
		echo '<h2>Organisation</h2><table class="form-table">';
		self::row( 'Organisation name', 'org_name', $s['org_name'] );
		self::row( 'Short name', 'org_short', $s['org_short'], 'text', 'Used in sentences. Leave empty to use the full name.' );
		self::row( 'Support email', 'support_email', $s['support_email'], 'email', 'Shown to users. New applications are mailed here.' );
		self::row( 'Admin emails', 'admin_emails', $s['admin_emails'], 'textarea', 'One per line. These people can log in as admin.' );
		self::row( 'Logo URL', 'logo_url', $s['logo_url'], 'url' );
		self::row( 'About', 'about', $s['about'], 'textarea' );
		self::row( 'What you do', 'programmes', $s['programmes'], 'textarea' );
		echo '</table><h2>Look</h2><table class="form-table">';
		self::row( 'Main colour', 'primary_color', $s['primary_color'], 'text', 'Example: #0b6aa2' );
		echo '<tr><th scope="row"><label for="theme">Theme</label></th><td><select id="theme" name="' . esc_attr( self::OPT ) . '[theme]">';
		foreach ( array( 'auto' => 'Follow the visitor device', 'light' => 'Always light', 'dark' => 'Always dark' ) as $k => $v ) { echo '<option value="' . esc_attr( $k ) . '"' . selected( $s['theme'], $k, false ) . '>' . esc_html( $v ) . '</option>'; }
		echo '</select></td></tr></table><h2>Handbook and agreement</h2><table class="form-table">';
		self::row( 'Handbook link or PDF URL', 'handbook_url', $s['handbook_url'], 'url', 'Upload the PDF in Media, then paste its URL. Leave empty to hide the handbook card.' );
		self::row( 'Handbook title', 'handbook_title', $s['handbook_title'] );
		self::row( 'Handbook short line', 'handbook_line', $s['handbook_line'] );
		self::row( 'Agreement text', 'agreement_text', $s['agreement_text'], 'textarea', 'Leave empty to use the standard agreement. A blank line starts a new paragraph.' );
		echo '</table><h2>Hours and credits</h2><table class="form-table">';
		self::row( 'Hours per credit', 'hours_per_credit', $s['hours_per_credit'], 'number', 'Target hours = credits x this number.' );
		self::row( 'Default target hours', 'target_hours', $s['target_hours'], 'number', 'Used when the intern has not chosen credits.' );
		echo '</table><h2>Apply form</h2><table class="form-table">';
		self::row( 'Fields (JSON)', 'apply_fields', $s['apply_fields'], 'textarea', 'Leave empty for the standard field list. See the README for the format.' );
		echo '</table><h2>Preview mode</h2><table class="form-table">';
		self::row( 'Demo mode', 'demo_mode', $s['demo_mode'], 'checkbox', 'Runs the portal with sample data in the visitor browser. Nothing is saved on the server and no mail is sent.' );
		echo '</table>'; submit_button(); echo '</form></div>';
	}
}
