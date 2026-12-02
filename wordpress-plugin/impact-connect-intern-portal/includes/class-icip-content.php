<?php
if ( ! defined( 'ABSPATH' ) ) { exit; }

/* Quiz, guide, day-1 feedback and hour-test questions. The neutral defaults live in content-default.json.
 * Admins edit them in the portal (Quiz tab). Edits are stored in the option icip_content. The answer key never leaves the server. */
class ICIP_Content {
	public static function defaults() {
		static $d = null;
		if ( null === $d ) { $d = json_decode( (string) file_get_contents( ICIP_DIR . 'includes/content-default.json' ), true ); }
		return $d;
	}
	public static function stored() { $o = get_option( 'icip_content', array() ); return is_array( $o ) ? $o : array(); }
	private static function tx( $v, $n ) { return mb_substr( sanitize_text_field( (string) $v ), 0, $n ); }

	public static function effective() {
		$d = self::defaults(); $o = self::stored();
		$c = array( 'quiz' => $d['quiz'], 'feedback' => $d['feedback'], 'tests' => $d['tests'] );
		if ( ! empty( $o['quiz']['qs'] ) ) { $c['quiz'] = $o['quiz']; }
		if ( ! empty( $o['feedback'] ) ) { $c['feedback'] = $o['feedback']; }
		if ( ! empty( $o['tests'] ) ) { $c['tests'] = $o['tests']; }
		$c['quiz'] = apply_filters( 'icip_quiz', $c['quiz'] );
		$c['quiz']['pass'] = min( count( $c['quiz']['qs'] ), max( 1, (int) $c['quiz']['pass'] ) );
		return $c;
	}
	public static function quiz_required() { return (bool) apply_filters( 'icip_quiz_required', true ); }
	public static function exempt_ids() { return (array) apply_filters( 'icip_quiz_exempt_ids', array() ); }
	public static function quiz_ok( $s ) { return ! self::quiz_required() || ! empty( $s['quiz']['pass'] ) || in_array( $s['id'] ?? '', self::exempt_ids(), true ); }

	/* What the browser may see: no answer key. */
	public static function public_config() {
		$c = self::effective(); $qs = array();
		foreach ( $c['quiz']['qs'] as $q ) { $qs[] = array( 'q' => $q['q'], 'o' => $q['o'], 'g' => $q['g'] ?? '' ); }
		return array(
			'quiz' => array( 'on' => self::quiz_required(), 'pass' => $c['quiz']['pass'], 'guide' => $c['quiz']['guide'], 'qs' => $qs ),
			'feedbackQuestions' => $c['feedback'],
			'testHours' => $c['tests']['hours'],
			'testQuestions' => array( 1 => $c['tests'][1] ?? $c['tests']['1'], 2 => $c['tests'][2] ?? $c['tests']['2'] ),
		);
	}
	public static function test_qs( $n ) { $c = self::effective(); return $c['tests'][ (string) $n ] ?? $c['tests'][ $n ]; }

	/* Validate admin input. Returns array( 'out' => ... ) or array( 'error' => ... ). */
	public static function clean( $c ) {
		$out = array(); $c = is_array( $c ) ? $c : array();
		if ( isset( $c['quiz']['qs'] ) && is_array( $c['quiz']['qs'] ) ) {
			$qs = array();
			foreach ( array_slice( $c['quiz']['qs'], 0, 50 ) as $x ) {
				$q = self::tx( $x['q'] ?? '', 300 ); if ( '' === $q ) { continue; }
				$o = array(); foreach ( array_slice( (array) ( $x['o'] ?? array() ), 0, 5 ) as $v ) { $v = self::tx( $v, 200 ); if ( '' !== $v ) { $o[] = $v; } }
				$a = (int) ( $x['a'] ?? -1 );
				if ( count( $o ) < 2 || $a < 0 || $a >= count( $o ) ) { return array( 'error' => 'Each question needs 2 to 5 options and one correct answer.' ); }
				$qs[] = array( 'q' => $q, 'o' => $o, 'a' => $a, 'g' => self::tx( $x['g'] ?? '', 120 ) );
			}
			if ( $qs ) {
				$guide = array();
				foreach ( array_slice( (array) ( $c['quiz']['guide'] ?? array() ), 0, 20 ) as $g ) { $t = self::tx( $g['t'] ?? '', 120 ); $p = self::tx( $g['p'] ?? '', 2000 ); if ( $t || $p ) { $guide[] = array( 't' => $t, 'p' => $p ); } }
				$out['quiz'] = array( 'pass' => min( count( $qs ), max( 1, (int) ( $c['quiz']['pass'] ?? 1 ) ) ), 'guide' => $guide, 'qs' => $qs );
			}
		}
		if ( isset( $c['feedback'] ) && is_array( $c['feedback'] ) ) {
			$f = array();
			foreach ( array_slice( $c['feedback'], 0, 12 ) as $i => $x ) { $q = self::tx( $x[1] ?? '', 300 ); if ( '' === $q ) { continue; } $k = preg_replace( '/[^a-z0-9]/i', '', (string) ( $x[0] ?? '' ) ); $f[] = array( $k ? substr( $k, 0, 20 ) : 'k' . $i, $q, self::tx( $x[2] ?? '', 300 ) ); }
			if ( $f ) { $out['feedback'] = $f; }
		}
		if ( isset( $c['tests'] ) && is_array( $c['tests'] ) ) {
			$h = array_map( 'intval', array_slice( (array) ( $c['tests']['hours'] ?? array() ), 0, 2 ) );
			$l = array();
			foreach ( array( 1, 2 ) as $n ) { $l[ $n ] = array(); foreach ( array_slice( (array) ( $c['tests'][ $n ] ?? array() ), 0, 10 ) as $q ) { $q = self::tx( $q, 300 ); if ( '' !== $q ) { $l[ $n ][] = $q; } } }
			if ( 2 === count( $h ) && $h[0] > 0 && $h[1] > $h[0] && $h[1] <= 1000 && $l[1] && $l[2] ) { $out['tests'] = array( 'hours' => $h, '1' => $l[1], '2' => $l[2] ); }
			elseif ( $h ) { return array( 'error' => 'Test hours must be two numbers, the second larger than the first, and each test needs questions.' ); }
		}
		return array( 'out' => $out );
	}
}
