<?php
if ( ! defined( 'ABSPATH' ) ) { exit; }

class OIP_Shortcode {
	private static $printed = false;

	public static function init() { add_shortcode( 'intern_portal', array( __CLASS__, 'render' ) ); }

	public static function config() {
		$s = OIP_Settings::get();
		$c = array(
			'orgName'      => $s['org_name'],
			'orgShort'     => $s['org_short'] ? $s['org_short'] : $s['org_name'],
			'supportEmail' => $s['support_email'],
			'logoUrl'      => $s['logo_url'],
			'about'        => $s['about'],
			'programmes'   => $s['programmes'],
			'primaryColor' => $s['primary_color'],
			'theme'        => $s['theme'],
			'handbookUrl'  => $s['handbook_url'],
			'handbookTitle'=> $s['handbook_title'],
			'handbookLine' => $s['handbook_line'],
			'agreementText'=> $s['agreement_text'],
			'targetHours'  => (int) $s['target_hours'],
			'hoursPerCredit' => (int) $s['hours_per_credit'],
		);
		$c = array_merge( $c, OIP_Content::public_config() );
		if ( $s['apply_fields'] ) { $c['applyFields'] = json_decode( $s['apply_fields'], true ); }
		if ( ! $s['demo_mode'] ) { $c['api'] = esc_url_raw( rest_url( 'open-intern-portal/v1' ) ); }
		return $c;
	}

	public static function render() {
		if ( self::$printed ) { return ''; }
		self::$printed = true;
		wp_enqueue_style( 'oip-portal', OIP_URL . 'assets/portal.css', array(), OIP_VERSION );
		wp_register_script( 'oip-portal', OIP_URL . 'assets/portal.js', array(), OIP_VERSION, true );
		wp_add_inline_script( 'oip-portal', 'window.INTERN_PORTAL_CONFIG=' . wp_json_encode( self::config() ) . ';', 'before' );
		wp_enqueue_script( 'oip-portal' );
		return '<div class="pt" id="pt" aria-live="polite"></div>';
	}
}
