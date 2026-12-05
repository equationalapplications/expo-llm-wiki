//! OKF helper port: timestamp parsing, trust-tier derivation and staleness
//! checks, following the OKF v0.3 read rules.
//!
//! Rust port of `packages/okf/src/v02-helpers.ts` (`deriveTrustTier`,
//! `isStaleAfter`) and `packages/okf/src/v03-helpers.ts`
//! (`parseOkfTimestamp`), matching TS semantics.

/// TrustTier mirrors the TS union: `'unverified' | 'machine-confirmed' | 'human-reviewed'`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TrustTier {
    Unverified,
    MachineConfirmed,
    HumanReviewed,
}

impl TrustTier {
    /// The exact TS string literal, used for DTO hydration parity.
    pub fn as_str(self) -> &'static str {
        match self {
            TrustTier::Unverified => "unverified",
            TrustTier::MachineConfirmed => "machine-confirmed",
            TrustTier::HumanReviewed => "human-reviewed",
        }
    }
}

/// ECMAScript WhiteSpace and LineTerminator code points, the set
/// `String.prototype.trim` removes. `str::trim` differs (U+0085, U+FEFF).
fn is_js_whitespace(c: char) -> bool {
    matches!(
        c,
        '\u{0009}'..='\u{000D}'
            | '\u{0020}'
            | '\u{00A0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200A}'
            | '\u{2028}'
            | '\u{2029}'
            | '\u{202F}'
            | '\u{205F}'
            | '\u{3000}'
            | '\u{FEFF}'
    )
}

/// TS `parseOkfTimestamp(value)`: epoch ms, or `None` when unparseable.
///
/// - a finite number passes through
/// - a string is trimmed (JS whitespace), then must be `YYYY-MM-DD` (UTC
///   midnight) or an RFC 3339 date-time with an explicit offset
/// - anything else -> `None`
pub fn parse_okf_timestamp(value: &serde_json::Value) -> Option<f64> {
    match value {
        serde_json::Value::Number(n) => n.as_f64().filter(|f| f.is_finite()),
        serde_json::Value::String(s) => parse_timestamp_str(s.trim_matches(is_js_whitespace)),
        _ => None,
    }
}

/// An already-trimmed date-only or date-time string. Works on bytes, so a
/// non-ASCII input can never split a `char`.
fn parse_timestamp_str(s: &str) -> Option<f64> {
    let bytes = s.as_bytes();
    let day_ms = parse_date(bytes.get(..10)?)?;
    if bytes.len() == 10 {
        return Some(day_ms as f64);
    }

    // `Thh:mm:ss`
    let time = bytes.get(10..19)?;
    if !matches!(time[0], b'T' | b't') || time[3] != b':' || time[6] != b':' {
        return None;
    }
    let hour = parse_digits(&time[1..3])?;
    let minute = parse_digits(&time[4..6])?;
    let second = parse_digits(&time[7..9])?;
    // Second 60 (leap second) rolls into the next minute through the sum.
    if hour > 23 || minute > 59 || second > 60 {
        return None;
    }

    // Optional fraction: the first three digits count, later ones drop.
    let mut rest = &bytes[19..];
    let mut frac_ms = 0_i64;
    if let Some((&b'.', after_dot)) = rest.split_first() {
        let digits = after_dot.iter().take_while(|b| b.is_ascii_digit()).count();
        if digits == 0 {
            return None;
        }
        let mut scale = 100_i64;
        for &b in after_dot[..digits].iter().take(3) {
            frac_ms += i64::from(b - b'0') * scale;
            scale /= 10;
        }
        rest = &after_dot[digits..];
    }

    let offset_ms: i64 = match rest {
        [b'Z' | b'z'] => 0,
        [sign @ (b'+' | b'-'), h1, h2, b':', m1, m2] => {
            let oh = parse_digits(&[*h1, *h2])?;
            let om = parse_digits(&[*m1, *m2])?;
            if oh > 23 || om > 59 {
                return None;
            }
            let magnitude = (oh * 60 + om) * 60_000;
            if *sign == b'-' {
                -magnitude
            } else {
                magnitude
            }
        }
        _ => return None,
    };

    let local_ms = day_ms + ((hour * 60 + minute) * 60 + second) * 1_000 + frac_ms;
    Some((local_ms - offset_ms) as f64)
}

/// A run of ASCII digits (callers pass two or four bytes).
fn parse_digits(bytes: &[u8]) -> Option<i64> {
    bytes.iter().try_fold(0_i64, |acc, &b| {
        b.is_ascii_digit().then(|| acc * 10 + i64::from(b - b'0'))
    })
}

/// Ten bytes `YYYY-MM-DD` -> UTC epoch ms at midnight, with the calendar
/// check: a year below 100 is rejected (TS `Date.UTC` maps 0..=99 to
/// 1900..=1999, so its round-trip fails), and the round-trip rejects dates
/// such as `2025-02-29` and `2025-04-31`.
fn parse_date(bytes: &[u8]) -> Option<i64> {
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return None;
    }
    let year = parse_digits(&bytes[..4])?;
    let month = parse_digits(&bytes[5..7])?;
    let day = parse_digits(&bytes[8..10])?;
    if year < 100 {
        return None;
    }

    let ts = utc_ms_from_civil(year, month, day);

    // Round-trip back through the calendar and reject any component that
    // doesn't match (mirrors the TS `new Date(ts)` component check).
    let (ry, rm, rd) = civil_from_utc_days(ts / 86_400_000);
    if ry != year || rm != month || rd != day {
        return None;
    }
    Some(ts)
}

/// Days-from-civil (Howard Hinnant) -> epoch ms at UTC midnight, equivalent
/// to `Date.UTC(year, month - 1, day)`.
fn utc_ms_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y - era * 400; // [0, 399]
    let mp = (month + 9) % 12; // Mar=0..Feb=11
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    let epoch_days = era * 146_097 + doe - 719_468;
    epoch_days * 86_400_000
}

/// Epoch days -> civil date; inverse of `utc_ms_from_civil`, mirroring the
/// TS round-trip through `new Date(ts)` UTC getters.
fn civil_from_utc_days(epoch_days: i64) -> (i64, i64, i64) {
    let z = epoch_days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097; // [0, 146096]
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365; // [0, 399]
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };
    (year, m, d)
}

/// TS `isStaleAfter(staleAfter, now)`:
/// - `null`, or a string that is empty after trimming -> `false`
/// - a finite number or parseable string -> `now >= cutoff` (inclusive)
/// - every other present value -> `true` (never fresh)
pub fn is_stale_after(stale_after: &serde_json::Value, now: i64) -> bool {
    match stale_after {
        serde_json::Value::Null => false,
        serde_json::Value::Number(n) => match n.as_f64() {
            Some(v) if v.is_finite() => now as f64 >= v,
            _ => true,
        },
        serde_json::Value::String(s) if s.trim_matches(is_js_whitespace).is_empty() => false,
        _ => match parse_okf_timestamp(stale_after) {
            Some(cutoff) => now as f64 >= cutoff,
            None => true,
        },
    }
}

/// JavaScript falsiness over the JSON values.
fn is_js_falsy(value: &serde_json::Value) -> bool {
    match value {
        serde_json::Value::Null => true,
        serde_json::Value::Bool(b) => !*b,
        serde_json::Value::Number(n) => n.as_f64() == Some(0.0),
        serde_json::Value::String(s) => s.is_empty(),
        _ => false,
    }
}

/// TS `deriveTrustTier(verified, generatedAt)`:
/// - a JS-falsy `verified` has no events; a non-array value is one event
///   only when it is a JSON object, absent otherwise
/// - #510 parity with the TS plain-object guard: an array element that is
///   not a JSON object (null, a scalar, an array) is ABSENT — dropped before
///   tiering on BOTH branches, so it can never throw or misread
/// - a non-null `generated_at` restricts to current events: objects whose
///   `at` parses and is `>=` the parsed `generated_at` (none when
///   `generated_at` does not parse)
/// - no current event -> `unverified`
/// - any current event with a string `by` starting `human:` ->
///   `human-reviewed`
/// - otherwise -> `machine-confirmed`
pub fn derive_trust_tier(
    verified: &serde_json::Value,
    generated_at: Option<&serde_json::Value>,
) -> TrustTier {
    let events: Vec<&serde_json::Value> = match verified {
        v if is_js_falsy(v) => Vec::new(),
        serde_json::Value::Array(arr) => arr.iter().filter(|v| v.is_object()).collect(),
        v if v.is_object() => vec![v],
        _ => Vec::new(),
    };

    // Outer `None`: unrestricted. `Some(None)`: unreadable cutoff.
    let restriction: Option<Option<f64>> = generated_at
        .filter(|g| !g.is_null())
        .map(parse_okf_timestamp);

    let mut tier = TrustTier::Unverified;
    for event in events {
        let current = match restriction {
            None => true,
            Some(cutoff) => {
                // #510: non-object events were already dropped above; an
                // object whose `at` does not parse is simply not current.
                let at = event.get("at").and_then(parse_okf_timestamp);
                matches!((at, cutoff), (Some(at), Some(cutoff)) if at >= cutoff)
            }
        };
        if !current {
            continue;
        }
        if let Some(by) = event.get("by").and_then(|b| b.as_str()) {
            if by.starts_with("human:") {
                return TrustTier::HumanReviewed;
            }
        }
        tier = TrustTier::MachineConfirmed;
    }
    tier
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    // UTC epoch ms.
    const JAN_1_2026: i64 = 1_767_225_600_000;
    const JUN_1_2026: i64 = 1_780_272_000_000;
    const JUN_15_2026: i64 = 1_781_481_600_000;
    const HOUR: i64 = 3_600_000;
    const DAY: i64 = 86_400_000;

    fn ts(s: &str) -> Option<f64> {
        parse_okf_timestamp(&json!(s))
    }

    fn at_ms(ms: i64) -> Option<f64> {
        Some(ms as f64)
    }

    fn tier(verified: Value, generated_at: Value) -> TrustTier {
        derive_trust_tier(&verified, Some(&generated_at))
    }

    // ---- derive_trust_tier ----

    #[test]
    fn trust_tier_none_is_unverified() {
        assert_eq!(
            derive_trust_tier(&serde_json::Value::Null, None),
            TrustTier::Unverified
        );
    }

    #[test]
    fn trust_tier_empty_array_is_unverified() {
        assert_eq!(derive_trust_tier(&json!([]), None), TrustTier::Unverified);
    }

    #[test]
    fn trust_tier_human_reviewed_when_by_human_prefixed() {
        let v = json!([{"by": "human:kurt", "at": "2025-01-01T00:00:00Z"}]);
        assert_eq!(derive_trust_tier(&v, None), TrustTier::HumanReviewed);
    }

    #[test]
    fn trust_tier_machine_confirmed_when_no_human() {
        let v = json!([
            {"by": "machine:tagger", "at": "2025-01-01T00:00:00Z"},
            {"by": "machine:other", "at": "2025-01-02T00:00:00Z"},
        ]);
        assert_eq!(derive_trust_tier(&v, None), TrustTier::MachineConfirmed);
    }

    #[test]
    fn trust_tier_mixed_human_wins() {
        let v = json!([
            {"by": "machine:tagger", "at": "2025-01-01T00:00:00Z"},
            {"by": "human:kurt", "at": "2025-01-02T00:00:00Z"},
        ]);
        assert_eq!(derive_trust_tier(&v, None), TrustTier::HumanReviewed);
    }

    #[test]
    fn trust_tier_non_string_by_is_not_human() {
        let v = json!([{"by": 123, "at": "2025-01-01T00:00:00Z"}]);
        assert_eq!(derive_trust_tier(&v, None), TrustTier::MachineConfirmed);
    }

    #[test]
    fn trust_tier_missing_by_is_not_human() {
        let v = json!([{"at": "2025-01-01T00:00:00Z"}]);
        assert_eq!(derive_trust_tier(&v, None), TrustTier::MachineConfirmed);
    }

    #[test]
    fn trust_tier_bare_mapping_is_one_event() {
        assert_eq!(
            derive_trust_tier(&json!({"by": "human:x"}), None),
            TrustTier::HumanReviewed
        );
    }

    #[test]
    fn trust_tier_string_literals_match_ts() {
        assert_eq!(TrustTier::Unverified.as_str(), "unverified");
        assert_eq!(TrustTier::MachineConfirmed.as_str(), "machine-confirmed");
        assert_eq!(TrustTier::HumanReviewed.as_str(), "human-reviewed");
    }

    // v02-helpers.test.ts `deriveTrustTier` twins (test 4)

    #[test]
    fn trust_tier_agent_or_process_is_machine_confirmed() {
        for by in ["reference_agent/gemini-2.5-pro", "process:finance-nightly"] {
            let v = json!([{"by": by, "at": "2026-01-01T00:00:00Z"}]);
            assert_eq!(derive_trust_tier(&v, None), TrustTier::MachineConfirmed);
        }
        let v = json!([{"by": "human:ahormati", "at": "2026-01-01T00:00:00Z"}]);
        assert_eq!(derive_trust_tier(&v, None), TrustTier::HumanReviewed);
    }

    #[test]
    fn trust_tier_unrestricted_human_is_sticky() {
        for later in ["process:cron-nightly", "process:librarian"] {
            let v = json!([
                {"by": "human:ahormati", "at": "2026-01-01T00:00:00Z"},
                {"by": later, "at": "2026-06-01T00:00:00Z"},
            ]);
            assert_eq!(derive_trust_tier(&v, None), TrustTier::HumanReviewed);
        }
        // No `at`: the sticky rule never reads it.
        let v = json!([{"by": "human:x"}]);
        assert_eq!(derive_trust_tier(&v, None), TrustTier::HumanReviewed);
    }

    #[test]
    fn trust_tier_human_at_or_after_generated_at_counts() {
        for at in ["2026-06-01T00:00:00Z", "2026-06-02T00:00:00Z"] {
            let v = json!([{"by": "human:x", "at": at}]);
            assert_eq!(tier(v, json!(JUN_1_2026)), TrustTier::HumanReviewed);
        }
    }

    #[test]
    fn trust_tier_human_before_generated_at_stops_counting() {
        let v = json!([
            {"by": "human:ahormati", "at": "2026-06-01T10:00:00Z"},
            {"by": "process:llm-wiki", "at": "2026-06-01T14:00:00Z"},
        ]);
        let gen = json!(JUN_1_2026 + 12 * HOUR);
        assert_eq!(tier(v, gen), TrustTier::MachineConfirmed);
    }

    #[test]
    fn trust_tier_unparseable_at_is_ignored() {
        let v = json!([{"by": "human:x", "at": "not-a-date"}]);
        assert_eq!(tier(v, json!(JUN_1_2026)), TrustTier::Unverified);
        let v = json!([
            {"by": "human:x", "at": "2026-01-01T00:00:00"},
            {"by": "process:y", "at": "2026-06-02T00:00:00Z"},
        ]);
        assert_eq!(tier(v, json!(JUN_1_2026)), TrustTier::MachineConfirmed);
    }

    #[test]
    fn trust_tier_unreadable_generated_at_is_unverified() {
        for gen in ["garbage", "2026-06-02T00:00:00"] {
            let v = json!([{"by": "human:x", "at": "2026-06-02T00:00:00Z"}]);
            assert_eq!(tier(v, json!(gen)), TrustTier::Unverified);
        }
    }

    #[test]
    fn trust_tier_accepts_bare_mapping() {
        let human = json!({"by": "human:x", "at": "2026-01-01T00:00:00Z"});
        assert_eq!(derive_trust_tier(&human, None), TrustTier::HumanReviewed);
        let agent = json!({"by": "agent/a", "at": "2026-01-01T00:00:00Z"});
        assert_eq!(derive_trust_tier(&agent, None), TrustTier::MachineConfirmed);
    }

    #[test]
    fn trust_tier_accepts_parseable_generated_at_string() {
        let gen = json!("2026-06-01T00:00:00Z");
        let after = json!([{"by": "human:x", "at": "2026-06-02T00:00:00Z"}]);
        assert_eq!(tier(after, gen.clone()), TrustTier::HumanReviewed);
        let before = json!([{"by": "human:x", "at": "2026-05-02T00:00:00Z"}]);
        assert_eq!(tier(before, gen), TrustTier::Unverified);
    }

    // restriction edges (test 5)

    #[test]
    fn trust_tier_null_generated_at_is_unrestricted() {
        let v = json!([{"by": "human:x"}]);
        assert_eq!(tier(v, Value::Null), TrustTier::HumanReviewed);
    }

    #[test]
    fn trust_tier_null_element_is_not_current() {
        let gen = json!(JUN_1_2026);
        assert_eq!(tier(json!([null]), gen.clone()), TrustTier::Unverified);
        let v = json!([null, {"by": "human:x", "at": "2026-06-02T00:00:00Z"}]);
        assert_eq!(tier(v, gen), TrustTier::HumanReviewed);
    }

    #[test]
    fn trust_tier_js_falsy_verified_is_unverified() {
        for v in [json!(0), json!(false), json!("")] {
            assert_eq!(derive_trust_tier(&v, None), TrustTier::Unverified);
        }
    }

    // ---- #510: corrupt okf_verified elements are absent on BOTH branches ----

    #[test]
    fn trust_tier_corrupt_elements_unrestricted_are_dropped() {
        // Before the #510 guard these read machine-confirmed (a non-object
        // element counted as an event); the TS guard made them unverified.
        assert_eq!(derive_trust_tier(&json!([null]), None), TrustTier::Unverified);
        assert_eq!(derive_trust_tier(&json!([42]), None), TrustTier::Unverified);
        assert_eq!(derive_trust_tier(&json!([[]]), None), TrustTier::Unverified);
    }

    #[test]
    fn trust_tier_corrupt_elements_restricted_are_dropped() {
        let gen = json!(JUN_1_2026);
        assert_eq!(tier(json!([null]), gen.clone()), TrustTier::Unverified);
        assert_eq!(tier(json!([42]), gen.clone()), TrustTier::Unverified);
        assert_eq!(tier(json!([[]]), gen), TrustTier::Unverified);
    }

    #[test]
    fn trust_tier_mixed_corrupt_and_valid() {
        let human = json!([null, {"by": "human:kurt", "at": "2026-01-01T00:00:00Z"}]);
        assert_eq!(derive_trust_tier(&human, None), TrustTier::HumanReviewed);
        let restricted = json!([42, {"by": "human:kurt", "at": "2026-07-01T00:00:00Z"}]);
        let gen = json!(JUN_1_2026);
        assert_eq!(tier(restricted, gen), TrustTier::HumanReviewed);
    }

    #[test]
    fn trust_tier_bare_scalar_verified_is_absent() {
        assert_eq!(derive_trust_tier(&json!("x"), None), TrustTier::Unverified);
        assert_eq!(derive_trust_tier(&json!(42), None), TrustTier::Unverified);
    }

    // ---- parse_okf_timestamp: v03-helpers.test.ts twins (test 1) ----

    #[test]
    fn timestamp_date_only_is_utc_midnight() {
        assert_eq!(ts("2026-01-01"), at_ms(JAN_1_2026));
    }

    #[test]
    fn timestamp_rejects_calendar_invalid_date() {
        assert_eq!(ts("2025-02-29"), None);
    }

    #[test]
    fn timestamp_z_offset() {
        assert_eq!(ts("2026-06-15T12:00:00Z"), at_ms(JUN_15_2026 + 12 * HOUR));
    }

    #[test]
    fn timestamp_offset_range() {
        assert_eq!(ts("2026-01-02T03:04:05+99:99"), None);
        // 2026-01-01T03:05:05Z
        let want = JAN_1_2026 + 3 * HOUR + 5 * 60_000 + 5_000;
        assert_eq!(ts("2026-01-02T03:04:05+23:59"), at_ms(want));
    }

    #[test]
    fn timestamp_numeric_offset() {
        // 2026-06-15T06:30:00Z
        let want = JUN_15_2026 + 6 * HOUR + 30 * 60_000;
        assert_eq!(ts("2026-06-15T12:00:00+05:30"), at_ms(want));
    }

    #[test]
    fn timestamp_fractional_seconds() {
        let want = JUN_15_2026 + 12 * HOUR + 123;
        assert_eq!(ts("2026-06-15T12:00:00.123Z"), at_ms(want));
    }

    #[test]
    fn timestamp_lowercase_and_long_fraction() {
        let want = JAN_1_2026 + DAY + 3 * HOUR + 4 * 60_000 + 5_000 + 123;
        assert_eq!(ts("2026-01-02t03:04:05.123456789z"), at_ms(want));
        let want = JUN_15_2026 + 10 * HOUR;
        assert_eq!(ts("2026-06-15T12:00:00+02:00"), at_ms(want));
    }

    #[test]
    fn timestamp_rejects_offsetless_date_time() {
        assert_eq!(ts("2026-01-01T00:00:00"), None);
    }

    #[test]
    fn timestamp_finite_number_passes_through() {
        let got = parse_okf_timestamp(&json!(JAN_1_2026));
        assert_eq!(got, at_ms(JAN_1_2026));
    }

    // Garbage, "" and non-scalar twins are covered by the retargeted
    // vectors below plus this one.
    #[test]
    fn timestamp_rejects_non_string_non_number() {
        for v in [Value::Null, json!({}), json!(["2026-01-01"])] {
            assert_eq!(parse_okf_timestamp(&v), None);
        }
    }

    // ---- parse_okf_timestamp: port vectors (test 2) ----

    #[test]
    fn timestamp_year_below_100_rejected() {
        assert_eq!(ts("0050-01-01"), None);
        assert_eq!(ts("0099-12-31T00:00:00Z"), None);
        assert!(ts("0100-01-01").is_some());
    }

    #[test]
    fn timestamp_leap_second_rolls_over() {
        assert_eq!(ts("2026-01-01T23:59:60Z"), at_ms(JAN_1_2026 + DAY));
    }

    #[test]
    fn timestamp_trims_js_whitespace_only() {
        assert_eq!(ts("\u{FEFF} 2026-01-01 \u{FEFF}"), at_ms(JAN_1_2026));
        assert_eq!(ts("\u{0085}2026-01-01"), None);
    }

    #[test]
    fn timestamp_rejects_out_of_range_time() {
        assert_eq!(ts("2026-01-01T24:00:00Z"), None);
        assert_eq!(ts("2026-01-01T00:60:00Z"), None);
    }

    // Retargeted from the former parse_stale_after vectors.

    #[test]
    fn timestamp_null_is_none() {
        assert_eq!(parse_okf_timestamp(&Value::Null), None);
    }

    #[test]
    fn timestamp_numeric_is_value() {
        let got = parse_okf_timestamp(&json!(1_738_368_000_000_i64));
        assert_eq!(got, Some(1_738_368_000_000.0));
    }

    #[test]
    fn timestamp_invalid_string_is_none() {
        assert_eq!(ts("not-a-date"), None);
        assert_eq!(ts("2025-2-1"), None);
        assert_eq!(ts(""), None);
    }

    #[test]
    fn timestamp_leap_day_rejected() {
        assert_eq!(ts("2025-02-29"), None);
    }

    #[test]
    fn timestamp_valid_date_is_utc_midnight() {
        // Date.UTC(2025, 1, 28)
        assert_eq!(ts("2025-02-28"), Some(1_740_700_800_000.0));
    }

    #[test]
    fn timestamp_leap_day_accepted_in_leap_year() {
        // Date.UTC(2024, 1, 29)
        assert_eq!(ts("2024-02-29"), Some(1_709_164_800_000.0));
    }

    #[test]
    fn timestamp_invalid_month_day_rejected() {
        assert_eq!(ts("2025-13-01"), None);
        assert_eq!(ts("2025-04-31"), None);
        assert_eq!(ts("2025-00-10"), None);
        assert_eq!(ts("2025-01-00"), None);
    }

    #[test]
    fn timestamp_non_scalar_is_none() {
        assert_eq!(parse_okf_timestamp(&json!([1, 2, 3])), None);
        assert_eq!(parse_okf_timestamp(&json!({"ts": 1})), None);
    }

    // ---- is_stale_after ----

    #[test]
    fn stale_null_is_false() {
        assert!(!is_stale_after(&serde_json::Value::Null, 1_735_219_200_000));
    }

    #[test]
    fn stale_now_equals_cutoff_is_true() {
        let cutoff = 1_735_219_200_000_i64;
        assert!(is_stale_after(&json!(cutoff), cutoff));
    }

    #[test]
    fn stale_now_before_cutoff_is_false() {
        assert!(!is_stale_after(
            &json!(1_735_219_200_000_i64),
            1_735_219_199_999
        ));
    }

    #[test]
    fn stale_now_after_cutoff_is_true() {
        assert!(is_stale_after(
            &json!(1_735_219_200_000_i64),
            1_735_219_200_001
        ));
    }

    #[test]
    fn stale_string_cutoff_uses_first_day_stale() {
        // stale_after is the first day that IS stale (UTC midnight).
        let cutoff = 1_740_700_800_000_i64; // 2025-02-28T00:00:00Z
        assert!(!is_stale_after(&json!("2025-02-28"), cutoff - 1));
        assert!(is_stale_after(&json!("2025-02-28"), cutoff));
    }

    #[test]
    fn stale_unparseable_is_true() {
        assert!(is_stale_after(&json!("garbage"), 9_999_999_999_999));
    }

    // v02-helpers.test.ts `isStaleAfter` twins (test 3)

    const NOW: i64 = 1_700_000_000_000;

    #[test]
    fn stale_null_never_stale() {
        // Also the twin of the TS `undefined` vector.
        assert!(!is_stale_after(&Value::Null, NOW));
    }

    #[test]
    fn stale_date_string_boundaries() {
        let v = json!("2026-01-01");
        assert!(is_stale_after(&v, JAN_1_2026));
        assert!(!is_stale_after(&v, JAN_1_2026 - DAY));
        assert!(is_stale_after(&v, JAN_1_2026 + 31 * DAY));
    }

    #[test]
    fn stale_epoch_ms_number() {
        let v = json!(JAN_1_2026);
        assert!(is_stale_after(&v, JAN_1_2026 + DAY));
        assert!(!is_stale_after(&v, JAN_1_2026 - 1));
    }

    #[test]
    fn stale_blank_strings_are_absent() {
        for s in ["", "  ", "   "] {
            assert!(!is_stale_after(&json!(s), NOW));
        }
    }

    #[test]
    fn stale_offset_date_time_compares_at_instant() {
        // 2026-01-01T06:30:00Z
        let cutoff = JAN_1_2026 + 6 * HOUR + 30 * 60_000;
        let v = json!("2026-01-01T12:00:00+05:30");
        assert!(is_stale_after(&v, cutoff));
        assert!(!is_stale_after(&v, cutoff - 1));
    }

    #[test]
    fn stale_present_but_unparseable_is_stale() {
        for v in [
            json!("not-a-date"),
            json!("2026-01-01T00:00:00"),
            json!(true),
            json!([]),
            json!({}),
        ] {
            assert!(is_stale_after(&v, NOW), "{v}");
        }
    }
}
