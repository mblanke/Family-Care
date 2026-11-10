import Foundation

/// Mirrors frontend/src/lib/format.ts — the server sends naive ISO strings and
/// the client renders them verbatim, never re-zoning.
enum Format {
    /// "2026-07-16T14:05:00" → "2:05 pm"
    static func time(_ iso: String) -> String {
        guard let tRange = iso.range(of: "T") else { return iso }
        let hms = iso[tRange.upperBound...]
        let parts = hms.split(separator: ":")
        guard parts.count >= 2, let h = Int(parts[0]), let m = Int(parts[1]) else { return iso }
        let ampm = h >= 12 ? "pm" : "am"
        let h12 = ((h + 11) % 12) + 1
        return "\(h12):" + String(format: "%02d", m) + " \(ampm)"
    }

    /// "2026-07-16" or "2026-07-16T…" → "Thursday, July 16"
    static func day(_ iso: String) -> String {
        guard let date = dateComponents(iso) else { return iso }
        let formatter = DateFormatter()
        formatter.dateFormat = "EEEE, MMMM d"
        return formatter.string(from: date)
    }

    /// "2026-07-16" → "July 16"
    static func shortDay(_ iso: String) -> String {
        guard let date = dateComponents(iso) else { return iso }
        let formatter = DateFormatter()
        formatter.dateFormat = "MMMM d"
        return formatter.string(from: date)
    }

    /// "2026-07-16" or "2026-07-16T…" → "July 16, 2026" (history entries)
    static func longDate(_ iso: String) -> String {
        guard let date = dateComponents(iso) else { return iso }
        let formatter = DateFormatter()
        formatter.dateFormat = "MMMM d, yyyy"
        return formatter.string(from: date)
    }

    /// 0 → "today", 1 → "tomorrow", n → "in n days" (Coming up list)
    static func daysUntil(_ days: Int) -> String {
        switch days {
        case 0: return "today"
        case 1: return "tomorrow"
        default: return "in \(days) days"
        }
    }

    /// "2026-07-16T14:05:00" → "July 16, 2:05 pm" (for history/reading timestamps)
    static func dayAndTime(_ iso: String) -> String {
        iso.contains("T") ? "\(shortDay(iso)), \(time(iso))" : shortDay(iso)
    }

    /// Server stamps (`created_at`, `recorded_at`) are naive UTC. For the care log the time of
    /// day matters at the bedside, so convert to the phone's wall clock: naive ISO in, naive ISO out.
    static func utcToLocal(_ iso: String, timeZone: TimeZone = .current) -> String {
        let parser = DateFormatter()
        parser.locale = Locale(identifier: "en_US_POSIX")
        parser.timeZone = TimeZone(identifier: "UTC")
        parser.dateFormat = "yyyy-MM-dd'T'HH:mm:ss"
        guard let date = parser.date(from: String(iso.prefix(19))) else { return iso }
        parser.timeZone = timeZone
        return parser.string(from: date)
    }

    /// Day count for a hospital stay: the admission day is day 1. Nil if the date is unreadable.
    static func dayNumber(since isoDay: String, today: Date = Date()) -> Int? {
        guard let start = dateComponents(isoDay) else { return nil }
        let cal = Calendar.current
        let days = cal.dateComponents([.day], from: cal.startOfDay(for: start), to: cal.startOfDay(for: today)).day ?? 0
        return max(days + 1, 1)
    }

    /// "1940-02-03" → "February 3, 1940 (age 86)". Plain calendar arithmetic, nothing clinical.
    static func birthDate(_ isoDay: String, today: Date = Date()) -> String {
        guard let date = dateComponents(isoDay) else { return isoDay }
        let formatter = DateFormatter()
        formatter.dateFormat = "MMMM d, yyyy"
        let cal = Calendar.current
        let age = cal.dateComponents([.year], from: cal.startOfDay(for: date), to: cal.startOfDay(for: today)).year ?? 0
        return "\(formatter.string(from: date)) (age \(age))"
    }

    /// "yyyy-MM-dd" → Date at local noon, for seeding a DatePicker.
    static func date(fromDay isoDay: String) -> Date? { dateComponents(isoDay) }

    /// A person's name made safe for a file name (letters, digits, dash only).
    static func fileSafe(_ name: String) -> String {
        let cleaned = name.map { $0.isLetter || $0.isNumber ? $0 : "-" }
        let s = String(cleaned).split(separator: "-").joined(separator: "-")
        return s.isEmpty ? "person" : s
    }

    /// Digits (and a leading +) for a tel: link.
    static func dialable(_ phone: String) -> String {
        phone.filter { $0.isNumber || $0 == "+" }
    }

    /// Builds a Date purely for *formatting* the calendar day named in the string.
    /// The components are interpreted in the current calendar, matching the web's
    /// `new Date(iso)` render-verbatim behavior for date-only strings.
    private static func dateComponents(_ iso: String) -> Date? {
        let dayPart = iso.split(separator: "T").first.map(String.init) ?? iso
        let nums = dayPart.split(separator: "-").compactMap { Int($0) }
        guard nums.count == 3 else { return nil }
        var comps = DateComponents()
        comps.year = nums[0]; comps.month = nums[1]; comps.day = nums[2]
        comps.hour = 12
        return Calendar.current.date(from: comps)
    }

    /// Local date -> "yyyy-MM-dd" (for query params like week start / month bounds).
    static func isoDate(_ date: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }

    /// Local date -> naive ISO datetime "yyyy-MM-ddTHH:mm:ss" (appointment wall-clock convention).
    static func isoDateTime(_ date: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
        return String(format: "%04d-%02d-%02dT%02d:%02d:%02d", c.year!, c.month!, c.day!, c.hour!, c.minute!, c.second!)
    }
}
