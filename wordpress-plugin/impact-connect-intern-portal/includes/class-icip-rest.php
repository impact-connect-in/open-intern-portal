<?php
// phpcs:disable WordPress.DB.DirectDatabaseQuery -- the plugin stores its own records in its own custom tables; there is no core API for that.
if ( ! defined( 'ABSPATH' ) ) { exit; }

class ICIP_Rest {
	const NS = 'impact-connect-intern-portal/v1';

	public static function init() { add_action( 'rest_api_init', array( __CLASS__, 'routes' ) ); }

	public static function routes() {
		// Apply, code, verify, forgot-cid and logout are intentionally public: they are the login entry points and run before any session exists. Each is rate limited.
		$open = '__return_true';
		$authed = array( __CLASS__, 'has_session' );
		register_rest_route( self::NS, '/apply', array( 'methods' => 'POST', 'callback' => array( __CLASS__, 'apply' ), 'permission_callback' => $open ) );
		register_rest_route( self::NS, '/code', array( 'methods' => 'POST', 'callback' => array( __CLASS__, 'code' ), 'permission_callback' => $open ) );
		register_rest_route( self::NS, '/verify', array( 'methods' => 'POST', 'callback' => array( __CLASS__, 'verify' ), 'permission_callback' => $open ) );
		register_rest_route( self::NS, '/forgot-cid', array( 'methods' => 'POST', 'callback' => array( __CLASS__, 'forgot_cid' ), 'permission_callback' => $open ) );
		register_rest_route( self::NS, '/logout', array( 'methods' => 'POST', 'callback' => array( __CLASS__, 'logout' ), 'permission_callback' => $open ) );
		register_rest_route( self::NS, '/state', array( 'methods' => 'GET', 'callback' => array( __CLASS__, 'state_route' ), 'permission_callback' => $authed ) );
		register_rest_route( self::NS, '/act', array( 'methods' => 'POST', 'callback' => array( __CLASS__, 'act' ), 'permission_callback' => $authed ) );
	}

	/* ---------- helpers ---------- */
	private static function ok( $extra = array() ) { return new WP_REST_Response( array_merge( array( 'ok' => true ), $extra ), 200 ); }
	private static function fail( $msg, $status = 200 ) { return new WP_REST_Response( array( 'ok' => false, 'message' => $msg ), $status ); }
	private static function hash( $v ) { return hash_hmac( 'sha256', $v, wp_salt( 'auth' ) ); }
	private static function email( $v ) { $e = strtolower( trim( (string) $v ) ); return is_email( $e ) ? $e : ''; }
	private static function t( $v, $n ) { return mb_substr( sanitize_text_field( (string) $v ), 0, $n ); }
	private static function limit( $key, $max, $secs ) {
		$k = 'icip_rl_' . md5( $key ); $n = (int) get_transient( $k );
		if ( $n >= $max ) { return false; }
		set_transient( $k, $n + 1, $secs ); return true;
	}
	private static function ip() { return isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : ''; }
	public static function mail( $to, $subject, $body ) {
		$st = get_option( 'icip_mail_stats', array( 'sent' => 0, 'failed' => 0, 'last_fail' => null ) );
		$ok = wp_mail( $to, $subject, $body );
		if ( $ok ) { $st['sent'] = (int) $st['sent'] + 1; } else { $st['failed'] = (int) $st['failed'] + 1; $st['last_fail'] = array( 'at' => gmdate( 'Y-m-d H:i' ), 'to' => $to, 'subject' => $subject ); }
		update_option( 'icip_mail_stats', $st, false );
		return $ok;
	}
	private static function org() { $s = ICIP_Settings::get(); return $s['org_name']; }

	private static function admin_emails() {
		$s = ICIP_Settings::get();
		return array_filter( array_map( 'strtolower', preg_split( '/[\s,]+/', (string) $s['admin_emails'] ) ) );
	}

	public static function has_session( WP_REST_Request $r ) {
		return null !== self::session( $r ) ? true : new WP_Error( 'icip_auth', 'Please log in again.', array( 'status' => 401 ) );
	}

	private static function session( WP_REST_Request $r ) {
		global $wpdb;
		$h = $r->get_header( 'authorization' );
		if ( ! $h || 0 !== stripos( $h, 'Bearer ' ) ) { return null; }
		$tok = trim( substr( $h, 7 ) );
		$row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM %i WHERE kind='token' AND hash=%s AND expires>%s", ICIP_DB::t( 'auth' ), self::hash( $tok ), current_time( 'mysql', true ) ), ARRAY_A );
		if ( ! $row ) { return null; }
		// Check the person is still allowed on every request: removed admins, suspended colleges and deleted records lose access at once.
		$ok = false;
		if ( 'admin' === $row['role'] ) { $ok = in_array( strtolower( (string) $row['email'] ), self::admin_emails(), true ); }
		elseif ( 'college' === $row['role'] ) { $c = ICIP_DB::get( $row['ref'] ); $ok = $c && ! empty( $c['cid'] ) && empty( $c['suspended'] ); }
		elseif ( 'intern' === $row['role'] ) { $st = ICIP_DB::get( $row['ref'] ); $ok = (bool) $st; }
		if ( ! $ok ) { $wpdb->delete( ICIP_DB::t( 'auth' ), array( 'id' => $row['id'] ) ); return null; }
		return array( 'role' => $row['role'], 'id' => $row['ref'], 'email' => $row['email'] );
	}

	/* ---------- public routes ---------- */
	public static function apply( WP_REST_Request $r ) {
		$p = $r->get_json_params(); $p = is_array( $p ) ? $p : array();
		if ( ! self::limit( 'apply' . self::ip(), 5, HOUR_IN_SECONDS ) ) { return self::fail( 'Too many tries. Please try again in an hour.' ); }
		$email = self::email( $p['email'] ?? '' ); $name = self::t( $p['name'] ?? '', 80 );
		if ( ! $email || strlen( $name ) < 3 ) { return self::fail( 'Enter your full name and a valid email.' ); }
		foreach ( ICIP_DB::find( 'student', $email ) as $x ) { return self::fail( 'This email has already applied.' ); }
		$form = array();
		if ( ! empty( $p['form'] ) && is_array( $p['form'] ) ) {
			foreach ( array_slice( $p['form'], 0, 80, true ) as $k => $v ) { $form[ sanitize_key( $k ) ] = self::t( $v, 600 ); }
		}
		$s = ICIP_Settings::get();
		$st = array(
			'phone' => preg_replace( '/[^0-9+]/', '', (string) ( $p['phone'] ?? '' ) ), 'applied' => gmdate( 'Y-m-d' ), 'name' => $name, 'email' => $email,
			'type' => 'Intern', 'college' => '', 'area' => self::t( $form['area_w'] ?? '', 80 ), 'credits' => 0, 'hours' => (int) $s['target_hours'],
			'status' => 'applied', 'decl' => false, 'work' => '', 'start' => '', 'updates' => array(), 'report' => '', 'closure' => null,
			'note' => self::t( $form['college'] ?? '', 150 ), 'form' => $form,
		);
		ICIP_DB::put( ICIP_DB::uid( 'S' ), 'student', $email, '', $st, true );
		self::mail( $s['support_email'], 'New internship application: ' . $name, "A new application was received from $name ($email).\nOpen the portal admin to review it." );
		return self::ok();
	}

	public static function code( WP_REST_Request $r ) {
		global $wpdb;
		$p = $r->get_json_params(); $p = is_array( $p ) ? $p : array();
		$email = self::email( $p['email'] ?? '' ); $role = in_array( $p['role'] ?? '', array( 'intern', 'college', 'admin' ), true ) ? $p['role'] : '';
		if ( ! $email || ! $role ) { return self::fail( 'Enter a valid email.' ); }
		if ( ! self::limit( 'code' . self::ip() . '|' . $email, 5, HOUR_IN_SECONDS ) || ! self::limit( 'codeip' . self::ip(), 20, HOUR_IN_SECONDS ) ) { return self::fail( 'Too many codes asked. Try again later.' ); }
		$ref = self::who( $email, $role, strtoupper( trim( (string) ( $p['cid'] ?? '' ) ) ) );
		// Same answer whether or not the email is known, so nobody can probe for accounts.
		if ( $ref ) {
			$code = (string) wp_rand( 100000, 999999 );
			$wpdb->insert( ICIP_DB::t( 'auth' ), array( 'kind' => 'code', 'hash' => self::hash( $email . '|' . $role . '|' . $code ), 'email' => $email, 'role' => $role, 'ref' => $ref, 'expires' => gmdate( 'Y-m-d H:i:s', time() + 600 ) ) );
			self::mail( $email, self::org() . ' login code', "Your login code is $code. It works for 10 minutes. If you did not ask for it, ignore this mail." );
		}
		return self::ok();
	}

	private static function who( $email, $role, $cid ) {
		if ( 'admin' === $role ) {
			if ( in_array( $email, self::admin_emails(), true ) ) { return $email; }
			return '';
		}
		if ( 'intern' === $role ) { $x = ICIP_DB::find( 'student', $email ); return $x ? $x[0]['id'] : ''; }
		if ( 'college' === $role ) {
			foreach ( ICIP_DB::find( 'college' ) as $c ) {
				$ems = array_map( 'strtolower', (array) ( $c['emails'] ?? array() ) ); $ems[] = strtolower( (string) ( $c['email'] ?? '' ) );
				if ( ! empty( $c['suspended'] ) ) { continue; }
				if ( $cid && isset( $c['cid'] ) && $c['cid'] === $cid && in_array( $email, $ems, true ) ) { return $c['id']; }
			}
		}
		return '';
	}

	public static function verify( WP_REST_Request $r ) {
		global $wpdb;
		$p = $r->get_json_params(); $p = is_array( $p ) ? $p : array();
		$email = self::email( $p['email'] ?? '' ); $role = (string) ( $p['role'] ?? '' ); $code = preg_replace( '/\D/', '', (string) ( $p['code'] ?? '' ) );
		if ( ! $email || strlen( $code ) !== 6 ) { return self::fail( 'Wrong code.' ); }
		if ( ! self::limit( 'ver' . self::ip() . '|' . $email, 10, HOUR_IN_SECONDS ) || ! self::limit( 'verip' . self::ip(), 60, HOUR_IN_SECONDS ) ) { return self::fail( 'Too many tries. Ask for a new code later.' ); }
		$t = ICIP_DB::t( 'auth' );
		$row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM %i WHERE kind='code' AND hash=%s AND expires>%s", $t, self::hash( $email . '|' . $role . '|' . $code ), current_time( 'mysql', true ) ), ARRAY_A );
		if ( ! $row ) { return self::fail( 'Wrong code.' ); }
		$wpdb->delete( $t, array( 'id' => $row['id'] ) );
		$tok = wp_generate_password( 40, false );
		$wpdb->insert( $t, array( 'kind' => 'token', 'hash' => self::hash( $tok ), 'email' => $email, 'role' => $role, 'ref' => $row['ref'], 'expires' => gmdate( 'Y-m-d H:i:s', time() + 3 * DAY_IN_SECONDS ) ) );
		$wpdb->query( $wpdb->prepare( 'DELETE FROM %i WHERE expires<%s', $t, current_time( 'mysql', true ) ) );
		return self::ok( array( 'token' => $tok ) );
	}

	public static function forgot_cid( WP_REST_Request $r ) {
		$p = $r->get_json_params(); $email = self::email( is_array( $p ) ? ( $p['email'] ?? '' ) : '' );
		if ( $email && self::limit( 'fc' . self::ip() . '|' . $email, 3, HOUR_IN_SECONDS ) ) {
			foreach ( ICIP_DB::find( 'college' ) as $c ) {
				$ems = array_map( 'strtolower', (array) ( $c['emails'] ?? array() ) );
				if ( in_array( $email, $ems, true ) ) { self::mail( $email, self::org() . ' College ID', 'Your College ID is ' . $c['cid'] . '.' ); }
			}
		}
		return self::ok();
	}

	public static function logout( WP_REST_Request $r ) {
		global $wpdb;
		$h = $r->get_header( 'authorization' );
		if ( $h && 0 === stripos( $h, 'Bearer ' ) ) { $wpdb->delete( ICIP_DB::t( 'auth' ), array( 'kind' => 'token', 'hash' => self::hash( trim( substr( $h, 7 ) ) ) ) ); }
		return self::ok();
	}

	/* ---------- state ---------- */
	private static function state_for( $me ) {
		$students = array(); $colleges = array();
		if ( 'admin' === $me['role'] ) { $students = ICIP_DB::find( 'student' ); $colleges = ICIP_DB::find( 'college' ); }
		elseif ( 'college' === $me['role'] ) { $students = array_map( function ( $x ) { unset( $x['feedback'] ); return $x; }, ICIP_DB::find( 'student', null, $me['id'] ) ); $c = ICIP_DB::get( $me['id'] ); $colleges = $c ? array( $c ) : array(); }
		else {
			$s = ICIP_DB::get( $me['id'] ); if ( $s && 'Intern' === ( $s['type'] ?? '' ) && ! ICIP_Content::quiz_ok( $s ) ) { unset( $s['work'], $s['prevWork'], $s['pprog'] ); $s['wkLocked'] = true; } $students = $s ? array( $s ) : array();
			if ( $s && ! empty( $s['college'] ) ) { $c = ICIP_DB::get( $s['college'] ); if ( $c ) { $colleges = array( array( 'id' => $c['id'], 'name' => $c['name'] ) ); } }
		}
		$admins = array();
		if ( 'admin' === $me['role'] ) { foreach ( self::admin_emails() as $e ) { $admins[] = array( 'email' => $e, 'name' => $e ); } }
		$out = array( 'me' => array( 'role' => 'intern' === $me['role'] ? 'student' : $me['role'], 'id' => $me['id'] ), 'students' => $students, 'colleges' => $colleges, 'admins' => $admins, 'app' => null );
		if ( 'admin' === $me['role'] ) { $out['mail'] = get_option( 'icip_mail_stats', array( 'sent' => 0, 'failed' => 0, 'last_fail' => null ) ); $out['content'] = ICIP_Content::effective(); }
		return $out;
	}

	public static function state_route( WP_REST_Request $r ) {
		$me = self::session( $r );
		if ( ! $me ) { return new WP_REST_Response( array( 'ok' => false ), 401 ); }
		return new WP_REST_Response( self::state_for( $me ), 200 );
	}

	/* ---------- actions ---------- */
	public static function act( WP_REST_Request $r ) {
		$me = self::session( $r );
		if ( ! $me ) { return new WP_REST_Response( array( 'ok' => false ), 401 ); }
		$p = $r->get_json_params(); $p = is_array( $p ) ? $p : array();
		$a = (string) ( $p['action'] ?? '' ); $id = (string) ( $p['id'] ?? '' ); $pl = is_array( $p['payload'] ?? null ) ? $p['payload'] : array();
		$s = ICIP_Settings::get(); $out = array();
		$is_admin = 'admin' === $me['role'];
		$mine = 'intern' === $me['role'] ? ICIP_DB::get( $me['id'] ) : null;
		$stu = null;
		if ( $id && 'addcol' !== $a ) { $stu = ICIP_DB::get( $id ); }

		switch ( $a ) {
			case 'upd':
			case 'edt':
				if ( ! $mine || 'working' !== $mine['status'] ) { return self::fail( 'You can log work after work is allocated.' ); }
				$hrs = (float) ( $pl['hrs'] ?? 0 ); $date = (string) ( $pl['date'] ?? '' ); $title = self::t( $pl['title'] ?? '', 120 ); $done = self::t( $pl['done'] ?? '', 1500 ); $link = esc_url_raw( (string) ( $pl['proof'] ?? '' ), array( 'https' ) );
				if ( ! ( $hrs > 0 && $hrs <= 12 ) || ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $date ) || ! $title || ! $done || ! $link ) { return self::fail( 'Add the date, hours (1 to 12), a title, the description and an https proof link.' ); }
				if ( $date > gmdate( 'Y-m-d', time() + 14 * HOUR_IN_SECONDS ) ) { return self::fail( 'You cannot log a future date.' ); }
				$ups = (array) $mine['updates']; $found = -1;
				foreach ( $ups as $i => $u ) { if ( ( $u['date'] ?? '' ) === $date ) { $found = $i; } }
				if ( 'upd' === $a && $found >= 0 ) { return self::fail( 'You already logged this date.' ); }
				if ( 'edt' === $a && $found < 0 ) { return self::fail( 'That entry was not found.' ); }
				$tc_raw = trim( (string) ( $pl['tc'] ?? '' ) );
				if ( '' !== $tc_raw && ( ! preg_match( '/^\d{1,3}$/', $tc_raw ) || (int) $tc_raw > 200 ) ) { return self::fail( 'Test cases must be a whole number from 0 to 200.' ); }
				$entry = array( 'date' => $date, 'hrs' => $hrs, 'title' => $title, 'done' => $done, 'proof' => array( 'link' => $link ) );
				if ( '' !== $tc_raw ) { $entry['tc'] = (int) $tc_raw; }
				if ( 'edt' === $a ) { $old = $ups[ $found ]; $entry['cm'] = $old['cm'] ?? array(); $entry['h'] = array_merge( (array) ( $old['h'] ?? array() ), array( array( 'at' => gmdate( 'Y-m-d' ), 'hrs' => $old['hrs'] ?? 0, 'title' => $old['title'] ?? '', 'done' => $old['done'] ?? '' ) ) ); $ups[ $found ] = $entry; }
				else { $ups[] = $entry; }
				usort( $ups, function ( $x, $y ) { return strcmp( $x['date'], $y['date'] ); } );
				$mine['updates'] = $ups; ICIP_DB::put( $mine['id'], 'student', $mine['email'], $mine['college'], $mine );
				break;

			case 'cmt':
				if ( ! $stu || ! ( $is_admin || ( 'college' === $me['role'] && $stu['college'] === $me['id'] ) ) ) { return self::fail( 'Not allowed.' ); }
				$text = self::t( $pl['text'] ?? '', 300 ); $date = (string) ( $pl['date'] ?? '' );
				if ( ! $text ) { return self::fail( 'Write a comment first.' ); }
				$who = 'Admin'; if ( ! $is_admin ) { $c = ICIP_DB::get( $me['id'] ); $who = $c ? $c['name'] : 'College'; }
				$ok = false;
				foreach ( $stu['updates'] as $i => $u ) {
					if ( ( $u['date'] ?? '' ) === $date ) {
						$cm = (array) ( $u['cm'] ?? array() ); $cm[] = array( 'by' => $is_admin ? 'admin' : 'college', 'who' => $who, 'at' => gmdate( 'Y-m-d' ), 't' => $text );
						$stu['updates'][ $i ]['cm'] = array_slice( $cm, -20 ); $ok = true;
					}
				}
				if ( ! $ok ) { return self::fail( 'That entry was not found.' ); }
				ICIP_DB::put( $stu['id'], 'student', $stu['email'], $stu['college'], $stu );
				break;

			case 'decl':
				if ( ! $mine ) { return self::fail( 'Not allowed.' ); }
				$name = self::t( $pl['name'] ?? '', 80 ); if ( strlen( $name ) < 3 ) { return self::fail( 'Type your full name.' ); }
				$mine['decl'] = true;
				$cr = (int) ( $pl['credits'] ?? 0 );
				if ( ! $mine['credits'] && $cr >= 1 && $cr <= 8 ) { $mine['credits'] = $cr; $mine['hours'] = $cr * (int) $s['hours_per_credit']; }
				if ( in_array( $mine['status'], array( 'applied', 'listed' ), true ) ) { $mine['status'] = 'review'; }
				ICIP_DB::put( $mine['id'], 'student', $mine['email'], $mine['college'], $mine );
				break;

			case 'orient':
				if ( ! $mine ) { return self::fail( 'Not allowed.' ); }
				$m = (string) ( $pl['m'] ?? '' );
				if ( ! preg_match( '/^[A-Za-z0-9_-]{1,40}$/', $m ) ) { return self::fail( 'Not allowed.' ); }
				$od = isset( $mine['orient'] ) && is_array( $mine['orient'] ) ? $mine['orient'] : array();
				if ( ! in_array( $m, $od, true ) && count( $od ) < 200 ) { $od[] = $m; }
				$mine['orient'] = $od;
				ICIP_DB::put( $mine['id'], 'student', $mine['email'], $mine['college'], $mine );
				break;

			case 'cagr':
				if ( 'college' !== $me['role'] ) { return self::fail( 'Not allowed.' ); }
				$c = ICIP_DB::get( $me['id'] ); $nm = self::t( $pl['name'] ?? '', 80 ); $rl = self::t( $pl['role'] ?? '', 60 );
				if ( ! $c || strlen( $nm ) < 3 || ! $rl ) { return self::fail( 'Add your name and role.' ); }
				$c['agr'] = array( 'name' => $nm, 'role' => $rl, 'date' => gmdate( 'Y-m-d' ) );
				ICIP_DB::put( $c['id'], 'college', $c['email'], '', $c );
				self::mail( $s['support_email'], 'College agreement approved: ' . $c['name'], $nm . ' (' . $rl . ') approved the agreement for ' . $c['name'] . '.' );
				break;

			case 'cadd':
			case 'aadd':
				$cidn = 'cadd' === $a ? ( 'college' === $me['role'] ? $me['id'] : '' ) : ( $is_admin ? (string) ( $pl['college_id'] ?? '' ) : '' );
				$c = $cidn ? ICIP_DB::get( $cidn ) : null;
				if ( ! $c || empty( $c['cid'] ) ) { return self::fail( 'Not allowed.' ); }
				if ( 'cadd' === $a && empty( $c['agr'] ) ) { return self::fail( 'Approve the college agreement first.' ); }
				$added = 0; $skipped = 0;
				foreach ( array_slice( (array) ( $pl['rows'] ?? array() ), 0, 50 ) as $row ) {
					$row = is_array( $row ) ? $row : array(); $em = self::email( $row['email'] ?? '' ); $nm = self::t( $row['name'] ?? '', 80 );
					$ph = preg_replace( '/[^0-9+]/', '', (string) ( $row['phone'] ?? '' ) );
					if ( ! $em || strlen( $nm ) < 3 || strlen( $ph ) < 8 || ICIP_DB::find( 'student', $em ) ) { $skipped++; continue; }
					$f = array(); foreach ( $row as $k => $v ) { if ( is_scalar( $v ) ) { $f[ sanitize_key( $k ) ] = self::t( $v, 200 ); } }
					$st = array( 'phone' => $ph, 'applied' => gmdate( 'Y-m-d' ), 'name' => $nm, 'email' => $em, 'type' => 'Intern', 'college' => $c['id'], 'area' => self::t( $row['course'] ?? 'To be allocated', 80 ), 'credits' => 0, 'hours' => (int) $s['target_hours'], 'status' => 'listed', 'decl' => false, 'work' => '', 'start' => '', 'updates' => array(), 'report' => '', 'closure' => null, 'form' => $f );
					ICIP_DB::put( ICIP_DB::uid( 'S' ), 'student', $em, $c['id'], $st, true );
					self::mail( $em, self::org() . ': you were added', 'Your college added you to the internship portal. Log in on the portal page with this email and sign the student agreement.' );
					$added++;
				}
				$out['added'] = $added; $out['skipped'] = $skipped;
				break;

			case 'cmark':
				if ( ! $stu || ! ( 'college' === $me['role'] && $stu['college'] === $me['id'] ) ) { return self::fail( 'Not allowed.' ); }
				$mk = self::t( $pl['marks'] ?? '', 20 ); $rk = self::t( $pl['remarks'] ?? '', 600 );
				if ( ! $mk && ! $rk ) { return self::fail( 'Write the marks or a remark.' ); }
				$stu['cmark'] = array( 'marks' => $mk, 'remarks' => $rk, 'date' => gmdate( 'Y-m-d' ) );
				ICIP_DB::put( $stu['id'], 'student', $stu['email'], $stu['college'], $stu );
				break;

			case 'exitreq':
				if ( ! $mine || in_array( $mine['status'], array( 'withdrawn', 'ended_early', 'completed' ), true ) ) { return self::fail( 'Not allowed.' ); }
				$rs = self::t( $pl['reason'] ?? '', 400 ); if ( strlen( $rs ) < 5 ) { return self::fail( 'Write the reason.' ); }
				$mine['exitReq'] = array( 'kind' => 'withdraw', 'by' => 'student', 'reason' => $rs, 'date' => gmdate( 'Y-m-d' ), 'stage' => $mine['college'] ? 'college' : 'org' );
				ICIP_DB::put( $mine['id'], 'student', $mine['email'], $mine['college'], $mine );
				self::mail( $s['support_email'], 'Exit request: ' . $mine['name'], 'The intern asked to withdraw. Open the portal admin.' );
				break;

			case 'exit':
				if ( ! $stu || ! ( $is_admin || ( 'college' === $me['role'] && $stu['college'] === $me['id'] ) ) ) { return self::fail( 'Not allowed.' ); }
				$kind = (string) ( $pl['kind'] ?? '' ); $rs = self::t( $pl['reason'] ?? '', 400 );
				if ( 'mentor' === $kind ) { if ( ! $is_admin ) { return self::fail( 'Not allowed.' ); } $stu['mentor'] = $rs; ICIP_DB::put( $stu['id'], 'student', $stu['email'], $stu['college'], $stu ); break; }
				if ( ! in_array( $kind, array( 'withdraw', 'orgend', 'mutual' ), true ) || strlen( $rs ) < 5 ) { return self::fail( 'Choose the kind and write a reason.' ); }
				$stu['exit'] = array( 'kind' => $kind, 'by' => $is_admin ? 'admin' : 'college', 'reason' => $rs, 'date' => gmdate( 'Y-m-d' ) );
				$stu['status'] = 'withdraw' === $kind ? 'withdrawn' : 'ended_early'; unset( $stu['exitReq'] );
				ICIP_DB::put( $stu['id'], 'student', $stu['email'], $stu['college'], $stu );
				self::mail( $stu['email'], self::org() . ': internship closed', 'Your internship was closed. Reason: ' . $rs );
				break;

			case 'exitok':
			case 'exitno':
				if ( ! $stu || empty( $stu['exitReq'] ) ) { return self::fail( 'Not allowed.' ); }
				$xq = $stu['exitReq']; $role = $is_admin ? 'admin' : ( 'college' === $me['role'] && $stu['college'] === $me['id'] ? 'college' : '' );
				if ( ! $role || ! ( ( 'college' === ( $xq['stage'] ?? '' ) && 'college' === $role ) || ( 'org' === ( $xq['stage'] ?? '' ) && 'admin' === $role ) ) ) { return self::fail( 'Not allowed.' ); }
				if ( 'exitno' === $a ) { unset( $stu['exitReq'] ); }
				elseif ( 'college' === $role ) { $stu['exitReq']['stage'] = 'org'; }
				else { $stu['exit'] = array( 'kind' => 'withdraw', 'by' => 'admin', 'reason' => $xq['reason'], 'date' => gmdate( 'Y-m-d' ) ); $stu['status'] = 'withdrawn'; unset( $stu['exitReq'] ); }
				ICIP_DB::put( $stu['id'], 'student', $stu['email'], $stu['college'], $stu );
				self::mail( $stu['email'], self::org() . ': exit request update', 'Your exit request was updated.' );
				break;

			case 'logo':
				$c = 'college' === $me['role'] ? ICIP_DB::get( $me['id'] ) : ( $is_admin ? ICIP_DB::get( (string) ( $pl['college_id'] ?? '' ) ) : null );
				$d = (string) ( $pl['data'] ?? '' );
				if ( ! $c || strlen( $d ) > 150000 || ! preg_match( '#^data:image/(png|jpeg);base64,[A-Za-z0-9+/=]+$#', $d ) ) { return self::fail( 'Use a PNG or JPEG logo under 150 KB.' ); }
				$c['logo'] = $d; ICIP_DB::put( $c['id'], 'college', $c['email'], '', $c );
				break;

			case 'cver':
			case 'cunver':
			case 'csusp':
				if ( ! $is_admin ) { return self::fail( 'Not allowed.' ); }
				$c = ICIP_DB::get( 'csusp' === $a ? (string) ( $pl['college_id'] ?? $id ) : $id );
				if ( ! $c || empty( $c['cid'] ) ) { return self::fail( 'College not found.' ); }
				if ( 'cver' === $a ) { $c['verified'] = array( 'date' => gmdate( 'Y-m-d' ), 'note' => self::t( $pl['note'] ?? '', 200 ) ); }
				elseif ( 'cunver' === $a ) { unset( $c['verified'] ); }
				else { $rs = self::t( $pl['reason'] ?? '', 300 ); if ( ! empty( $c['suspended'] ) ) { unset( $c['suspended'] ); } else { $c['suspended'] = array( 'date' => gmdate( 'Y-m-d' ), 'reason' => $rs ); } }
				ICIP_DB::put( $c['id'], 'college', $c['email'], '', $c );
				break;

			case 'addem':
				$c = $is_admin ? ICIP_DB::get( (string) ( $pl['college_id'] ?? $id ) ) : ( 'college' === $me['role'] ? ICIP_DB::get( $me['id'] ) : null );
				$ne = self::email( $pl['email'] ?? '' );
				if ( ! $c || ! $ne ) { return self::fail( 'Enter a valid email.' ); }
				$ems = array_values( array_unique( array_merge( (array) $c['emails'], array( $ne ) ) ) );
				if ( count( $ems ) > 6 ) { return self::fail( 'Up to 6 emails only.' ); }
				$c['emails'] = $ems; ICIP_DB::put( $c['id'], 'college', $c['email'], '', $c );
				self::mail( $ne, self::org() . ' internship portal', 'You can now log in for ' . $c['name'] . ' with your email and College ID ' . $c['cid'] . '.' );
				break;

			case 'resend':
				if ( ! $is_admin ) { return self::fail( 'Not allowed.' ); }
				$c = ICIP_DB::get( $id );
				if ( $c && ! empty( $c['cid'] ) ) { foreach ( (array) $c['emails'] as $e ) { self::mail( $e, self::org() . ' internship portal', 'Your College ID is ' . $c['cid'] . '. Log in on the portal page.' ); } }
				elseif ( $stu ) { self::mail( $stu['email'], self::org() . ' internship portal', 'Log in on the portal page with this email to continue.' ); }
				else { return self::fail( 'Not found.' ); }
				break;

			case 'set':
				if ( ! $is_admin || ! $stu ) { return self::fail( 'Not allowed.' ); }
				$st = (string) ( $pl['status'] ?? '' );
				if ( ! in_array( $st, array( 'approved', 'hold', 'rejected', 'blacklisted' ), true ) ) { return self::fail( 'Not allowed.' ); }
				$stu['status'] = $st; ICIP_DB::put( $stu['id'], 'student', $stu['email'], $stu['college'], $stu );
				self::mail( $stu['email'], self::org() . ' application update', 'Your application status is now: ' . $st . '.' );
				break;

			case 'content':
				if ( ! $is_admin ) { return self::fail( 'Not allowed.' ); }
				if ( ! empty( $pl['reset'] ) ) { delete_option( 'icip_content' ); break; }
				$r = ICIP_Content::clean( $pl['content'] ?? array() );
				if ( isset( $r['error'] ) ) { return self::fail( $r['error'] ); }
				update_option( 'icip_content', $r['out'], false );
				break;

			case 'quiz':
				if ( ! $mine || 'Intern' !== ( $mine['type'] ?? '' ) || ! in_array( $mine['status'], array( 'approved', 'working' ), true ) ) { return self::fail( 'The quiz is not open for you now.' ); }
				$qz = ICIP_Content::effective()['quiz']; $an = is_array( $pl['answers'] ?? null ) ? array_values( $pl['answers'] ) : array();
				if ( count( $an ) !== count( $qz['qs'] ) ) { return self::fail( 'Answer all questions.' ); }
				$sc = 0; $wrong = array();
				foreach ( $qz['qs'] as $i => $q ) { if ( (int) $an[ $i ] === (int) $q['a'] ) { $sc++; } else { $wrong[] = $i; } }
				$o = is_array( $mine['quiz'] ?? null ) ? $mine['quiz'] : array( 'attempts' => 0 );
				$o['attempts'] = (int) ( $o['attempts'] ?? 0 ) + 1; $o['score'] = $sc; $o['at'] = gmdate( 'Y-m-d' );
				if ( $sc >= $qz['pass'] && empty( $o['pass'] ) ) { $o['pass'] = true; $o['passAt'] = gmdate( 'Y-m-d' ); }
				$mine['quiz'] = $o;
				ICIP_DB::put( $mine['id'], 'student', $mine['email'], $mine['college'], $mine );
				$out['quiz'] = array( 'score' => $sc, 'total' => count( $qz['qs'] ), 'pass' => $sc >= $qz['pass'], 'wrong' => $wrong );
				break;

			case 'feedback':
				if ( ! $mine || 'Intern' !== ( $mine['type'] ?? '' ) || 'working' !== $mine['status'] || empty( $mine['updates'] ) ) { return self::fail( 'Feedback opens after you log your first work.' ); }
				if ( ! empty( $mine['feedback']['a'] ) ) { return self::fail( 'You already sent this.' ); }
				$an = array();
				foreach ( ICIP_Content::effective()['feedback'] as $q ) { $v = self::t( $pl[ $q[0] ] ?? '', 600 ); if ( mb_strlen( $v ) < 3 ) { return self::fail( 'Please answer every question. A line or two is enough.' ); } $an[ $q[0] ] = $v; }
				$mine['feedback'] = array( 'at' => gmdate( 'Y-m-d' ), 'a' => $an );
				ICIP_DB::put( $mine['id'], 'student', $mine['email'], $mine['college'], $mine );
				break;

			case 'test':
				if ( ! $mine || 'Intern' !== ( $mine['type'] ?? '' ) || 'working' !== $mine['status'] ) { return self::fail( 'Not allowed.' ); }
				$hs = ICIP_Content::effective()['tests']['hours']; $n = 2 === (int) ( $pl['n'] ?? 1 ) ? 2 : 1; $need = (int) $hs[ $n - 1 ];
				$tot = 0; foreach ( (array) ( $mine['updates'] ?? array() ) as $u ) { $tot += (float) ( $u['hrs'] ?? 0 ); }
				$done = (array) ( $mine['tests'] ?? array() ); $has = function ( $k ) use ( $done ) { foreach ( $done as $d ) { if ( (int) $d['n'] === $k ) { return true; } } return false; };
				if ( 2 === $n && ! $has( 1 ) ) { return self::fail( 'Send the first test first.' ); }
				if ( $has( $n ) ) { return self::fail( 'You already sent this test.' ); }
				if ( $tot < $need ) { return self::fail( "This test opens at $need logged hours." ); }
				$qs = ICIP_Content::test_qs( $n ); $an = is_array( $pl['answers'] ?? null ) ? $pl['answers'] : array(); $qa = array();
				foreach ( $qs as $i => $q ) { $v = mb_substr( sanitize_text_field( (string) ( $an[ 'q' . $i ] ?? '' ) ), 0, 800 ); if ( mb_strlen( $v ) < 10 ) { return self::fail( 'Answer every question, a few lines each. This report goes to your college.' ); } $qa[] = array( 'q' => $q, 'a' => $v ); }
				$rec = array( 'n' => $n, 'need' => $need, 'at' => gmdate( 'Y-m-d' ), 'hours' => $tot, 'qa' => $qa, 'sent' => '' );
				$col = ! empty( $mine['college'] ) ? ICIP_DB::get( $mine['college'] ) : null;
				if ( $col ) {
					$to = array_unique( array_filter( array_map( 'strtolower', array_merge( (array) ( $col['emails'] ?? array() ), array( (string) ( $col['email'] ?? '' ) ) ) ) ) );
					$body = self::org() . ": $need-hour test report\n\nIntern: {$mine['name']} ({$mine['email']})\nHours logged: $tot\n\n";
					foreach ( $qa as $i => $x ) { $body .= 'Q' . ( $i + 1 ) . '. ' . $x['q'] . "\n" . $x['a'] . "\n\n"; }
					$any = false; foreach ( $to as $e ) { if ( self::mail( $e, self::org() . ": $need-hour test report for {$mine['name']}", $body ) ) { $any = true; } }
					if ( $any ) { $rec['sent'] = gmdate( 'Y-m-d' ); }
				}
				$done[] = $rec; $mine['tests'] = $done;
				ICIP_DB::put( $mine['id'], 'student', $mine['email'], $mine['college'], $mine );
				break;

			case 'alloc':
				if ( ! $is_admin || ! $stu ) { return self::fail( 'Not allowed.' ); }
				$work = self::t( $pl['work'] ?? '', 800 ); $start = (string) ( $pl['start'] ?? '' );
				if ( ! $work || ! preg_match( '/^\d{4}-\d{2}-\d{2}$/', $start ) ) { return self::fail( 'Add work details and a start date.' ); }
				if ( ! ICIP_Content::quiz_ok( $stu ) ) { return self::fail( 'This intern has not passed the quiz yet.' ); }
				if ( ! empty( $stu['updates'] ) && empty( $pl['reviewed'] ) ) { return self::fail( 'Confirm that the earlier work proof was reviewed.' ); }
				if ( ! empty( $stu['work'] ) ) { $pw = (array) ( $stu['prevWork'] ?? array() ); $pw[] = array( 'work' => $stu['work'], 'start' => $stu['start'] ?? '', 'at' => $stu['allocAt'] ?? '' ); $stu['prevWork'] = array_slice( $pw, -20 ); }
				$stu['work'] = $work; $stu['start'] = $start; $stu['allocAt'] = gmdate( 'Y-m-d' ); $stu['status'] = 'working';
				ICIP_DB::put( $stu['id'], 'student', $stu['email'], $stu['college'], $stu );
				self::mail( $stu['email'], self::org() . ': your work is allocated', "Work: $work\nStart date: $start" );
				break;

			case 'fin':
				if ( ! $mine || 'working' !== $mine['status'] ) { return self::fail( 'Not allowed.' ); }
				$tot = 0; foreach ( (array) $mine['updates'] as $u ) { $tot += (float) ( $u['hrs'] ?? 0 ); }
				if ( $tot < (float) $mine['hours'] ) { return self::fail( 'You have ' . ( (float) $mine['hours'] - $tot ) . ' hours left. Finish all hours first.' ); }
				$mine['status'] = 'wrapup'; ICIP_DB::put( $mine['id'], 'student', $mine['email'], $mine['college'], $mine );
				break;

			case 'rvc':
			case 'rva':
				$w = 'rvc' === $a ? 'C' : 'A';
				if ( ! $stu || 'wrapup' !== $stu['status'] ) { return self::fail( 'Not allowed.' ); }
				if ( 'A' === $w && ! $is_admin ) { return self::fail( 'Not allowed.' ); }
				if ( 'C' === $w && ! ( 'college' === $me['role'] && $stu['college'] === $me['id'] ) ) { return self::fail( 'Not allowed.' ); }
				$note = self::t( $pl['note'] ?? '', 400 ); $rt = (int) ( $pl['rating'] ?? 0 );
				if ( strlen( $note ) < 5 || $rt < 1 || $rt > 5 ) { return self::fail( 'Write a short review.' ); }
				$stu[ 'rev' . $w ] = array( 'rating' => $rt, 'note' => $note, 'date' => gmdate( 'Y-m-d' ) );
				if ( ! empty( $stu['revA'] ) && ( ! empty( $stu['revC'] ) || empty( $stu['college'] ) ) ) { $stu['status'] = 'report'; self::mail( $stu['email'], self::org() . ': write your project report', 'Both reviews are in. You can now write your project report.' ); }
				ICIP_DB::put( $stu['id'], 'student', $stu['email'], $stu['college'], $stu );
				break;

			case 'rep':
				if ( ! $mine || 'report' !== $mine['status'] ) { return self::fail( 'Not allowed.' ); }
				$link = esc_url_raw( (string) ( $pl['link'] ?? '' ), array( 'https' ) ); $sum = self::t( $pl['summary'] ?? '', 1500 ); $lrn = self::t( $pl['learning'] ?? '', 1500 );
				if ( ! $link || strlen( $sum ) < 10 || strlen( $lrn ) < 10 ) { return self::fail( 'Add an https report link, a summary and what you learned.' ); }
				$f = is_array( $pl['f'] ?? null ) ? array_map( function ( $v ) { return is_scalar( $v ) ? mb_substr( sanitize_text_field( (string) $v ), 0, 600 ) : ''; }, $pl['f'] ) : array();
				$mine['rep'] = array( 'title' => self::t( $pl['title'] ?? 'Project report', 120 ), 'link' => $link, 'file' => '', 'summary' => $sum, 'learning' => $lrn, 'f' => $f, 'date' => gmdate( 'Y-m-d' ) );
				$mine['rpC'] = null; $mine['rpA'] = null; $mine['changes'] = ''; $mine['status'] = 'verify';
				ICIP_DB::put( $mine['id'], 'student', $mine['email'], $mine['college'], $mine );
				break;

			case 'rpc':
			case 'rpa':
				$w = 'rpc' === $a ? 'C' : 'A';
				if ( ! $stu || 'verify' !== $stu['status'] ) { return self::fail( 'Not allowed.' ); }
				if ( 'A' === $w && ! $is_admin ) { return self::fail( 'Not allowed.' ); }
				if ( 'C' === $w && ! ( 'college' === $me['role'] && $stu['college'] === $me['id'] ) ) { return self::fail( 'Not allowed.' ); }
				$okk = ! empty( $pl['ok'] ); $note = self::t( $pl['note'] ?? '', 400 );
				if ( ! $okk && strlen( $note ) < 5 ) { return self::fail( 'Tell the student what to change.' ); }
				$stu[ 'rp' . $w ] = array( 'ok' => $okk, 'note' => $note, 'date' => gmdate( 'Y-m-d' ) );
				if ( ! $okk ) { $stu['changes'] = ( 'C' === $w ? 'College: ' : 'Admin: ' ) . $note; $stu['status'] = 'report'; $stu['rpC'] = null; $stu['rpA'] = null; }
				ICIP_DB::put( $stu['id'], 'student', $stu['email'], $stu['college'], $stu );
				break;

			case 'issue':
				if ( ! $is_admin || ! $stu || 'verify' !== $stu['status'] ) { return self::fail( 'Not allowed.' ); }
				if ( empty( $stu['rpA']['ok'] ) || ( ! empty( $stu['college'] ) && empty( $stu['rpC']['ok'] ) ) ) { return self::fail( 'The report must be approved first.' ); }
				$n = (int) get_option( 'icip_cert_n', 0 ) + 1; update_option( 'icip_cert_n', $n, false );
				$no = 'CERT-' . gmdate( 'Y' ) . '-' . str_pad( (string) $n, 4, '0', STR_PAD_LEFT );
				$stu['cert'] = array( 'no' => $no, 'date' => gmdate( 'Y-m-d' ) ); $stu['doneAt'] = gmdate( 'Y-m-d' ); $stu['status'] = 'completed';
				ICIP_DB::put( $stu['id'], 'student', $stu['email'], $stu['college'], $stu );
				$out['cert'] = $no;
				self::mail( $stu['email'], self::org() . ' certificate', "Congratulations. Your certificate number is $no." );
				break;

			case 'addcol':
				if ( ! $is_admin ) { return self::fail( 'Not allowed.' ); }
				$name = self::t( $pl['name'] ?? '', 150 ); $ems = array();
				foreach ( (array) ( $pl['emails'] ?? array() ) as $e ) { $e = self::email( $e ); if ( $e ) { $ems[ $e ] = $e; } }
				$ems = array_slice( array_values( $ems ), 0, 3 );
				if ( ! $name || ! $ems ) { return self::fail( 'Add a name and valid emails (1 to 3).' ); }
				$alpha = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; $cid = '';
				do { $cid = 'CID-'; for ( $i = 0; $i < 6; $i++ ) { $cid .= $alpha[ wp_rand( 0, strlen( $alpha ) - 1 ) ]; } $dup = false; foreach ( ICIP_DB::find( 'college' ) as $c ) { if ( ( $c['cid'] ?? '' ) === $cid ) { $dup = true; } } } while ( $dup );
				$cidn = ICIP_DB::uid( 'C' );
				ICIP_DB::put( $cidn, 'college', $ems[0], '', array( 'name' => $name, 'email' => $ems[0], 'emails' => $ems, 'cid' => $cid, 'mailed' => true, 'agr' => null ), true );
				foreach ( $ems as $e ) { self::mail( $e, self::org() . ' internship portal', "Your College ID is $cid. Log in on the portal page with your email and this ID." ); }
				$out['cid'] = $cid;
				break;

			default:
				return self::fail( 'This action is not available in this version yet.' );
		}
		$out['state'] = self::state_for( $me );
		return self::ok( $out );
	}
}
