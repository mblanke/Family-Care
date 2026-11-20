import Foundation
import UIKit

/// Pure wound-log helpers (unit-tested). The app describes what was recorded; it never judges it.
enum WoundFormat {
    static let photoSteps = [
        "Take it at the dressing change your care team scheduled — never remove a dressing just for a photo.",
        "After cleaning, before the new dressing goes on.",
        "Put a paper ruler next to the wound, with today's date written on it.",
        "Hold the camera straight on, about 30–50 cm away. Then take one wider shot showing where it is on the foot.",
        "Same room and lighting each time, plain background, no faces.",
    ]

    static let tissue: [(value: String, label: String)] = [
        ("closed", "Closed / healed over"), ("epithelial", "Pink new skin"),
        ("granulation", "Red, moist (granulation)"), ("slough", "Yellow or stringy (slough)"),
        ("necrotic", "Black or hard (necrotic)"),
    ]
    static let amount: [(value: String, label: String)] = [
        ("none", "None"), ("light", "Light"), ("moderate", "Moderate"), ("heavy", "Heavy"),
    ]
    static let colour: [(value: String, label: String)] = [
        ("clear", "Clear"), ("bloody", "Bloody"), ("yellow_green", "Yellow-green"), ("other", "Other"),
    ]

    /// "Right sole, under big toe"
    static func title(_ wound: Wound) -> String {
        let side = ["left": "Left", "right": "Right"][wound.laterality] ?? ""
        return [side, wound.site].filter { !$0.isEmpty }.joined(separator: " ")
    }

    /// "" -> nil; accepts a decimal comma; nil when it is not a number.
    static func number(_ text: String) -> Double? {
        let trimmed = text.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
        guard !trimmed.isEmpty, let value = Double(trimmed), value.isFinite else { return nil }
        return value
    }

    /// True when the field is empty or holds a number (used to block a save on junk input).
    static func isBlankOrNumber(_ text: String) -> Bool {
        text.trimmingCharacters(in: .whitespaces).isEmpty || number(text) != nil
    }

    /// "yes" -> true, "no" -> false, anything else (not answered) -> nil.
    static func yesNo(_ choice: String) -> Bool? {
        choice == "yes" ? true : (choice == "no" ? false : nil)
    }

    /// Longest edge the app uploads. Plenty for a clinician to zoom, and small enough that the
    /// timeline and the PDF do not have to decode full camera originals.
    static let maxUploadEdge: CGFloat = 2048

    /// Size to draw a photo at so its longest edge is at most `maxUploadEdge` (never upscaled).
    static func uploadSize(for size: CGSize) -> CGSize {
        let longest = max(size.width, size.height)
        guard longest > maxUploadEdge, longest > 0 else { return size }
        let factor = maxUploadEdge / longest
        return CGSize(width: (size.width * factor).rounded(), height: (size.height * factor).rounded())
    }

    /// JPEG bytes for upload, downscaled to `maxUploadEdge` and with orientation baked in.
    static func uploadData(_ image: UIImage) -> Data? {
        let target = uploadSize(for: image.size)
        let format = UIGraphicsImageRendererFormat.default()
        format.scale = 1
        let scaled = UIGraphicsImageRenderer(size: target, format: format).image { _ in
            image.draw(in: CGRect(origin: .zero, size: target))
        }
        return scaled.jpegData(compressionQuality: 0.85)
    }

    /// 2.0 -> "2", 1.5 -> "1.5"
    static func trim(_ value: Double) -> String {
        value == value.rounded() ? String(Int(value)) : String(format: "%.2f", value)
            .replacingOccurrences(of: "0+$", with: "", options: .regularExpression)
    }

    /// One factual line per entry, mirroring the web's describe().
    static func summary(_ e: WoundEntry) -> String {
        var parts: [String] = []
        if let l = e.lengthCm, let w = e.widthCm {
            parts.append("\(trim(l)) × \(trim(w)) cm" + (e.areaCm2.map { " (\(trim($0)) cm²)" } ?? ""))
        }
        if let d = e.depthCm { parts.append("depth \(trim(d)) cm") }
        if let t = e.tissue { parts.append("bed: \(t)") }
        if let a = e.drainageAmount {
            let bits = [a, e.drainageColour?.replacingOccurrences(of: "_", with: "-"), e.odour == true ? "odour" : nil]
            parts.append("drainage: " + bits.compactMap { $0 }.joined(separator: ", "))
        }
        let skin = [
            e.redness == true ? "redness" + (e.rednessCm.map { " \(trim($0)) cm" } ?? "") : nil,
            e.warmth == true ? "warmth" : nil, e.swelling == true ? "swelling" : nil,
            e.maceration == true ? "soggy skin" : nil,
        ].compactMap { $0 }
        if !skin.isEmpty { parts.append("skin: " + skin.joined(separator: ", ")) }
        if let p = e.pain { parts.append("pain \(p)/10") }
        if let t = e.tempC { parts.append("\(trim(t)) °C") }
        if let g = e.glucoseMmol { parts.append("glucose \(trim(g)) mmol/L") }
        if let o = e.offloadingWorn { parts.append("offloading worn: \(o ? "yes" : "no")") }
        if let d = e.dressing { parts.append("dressing: \(d)") }
        return parts.isEmpty ? "No measurements recorded." : parts.joined(separator: " · ")
    }

    /// Entries that have an area, oldest first (for the trend chart).
    static func areaSeries(_ entries: [WoundEntry]) -> [(recordedAt: String, area: Double)] {
        entries.compactMap { e in e.areaCm2.map { (e.recordedAt, $0) } }
            .sorted { $0.recordedAt < $1.recordedAt }
    }

    /// The newest two close-up photos as (previous, latest), or nil when there are fewer than two.
    static func comparePair(_ entries: [WoundEntry]) -> (previous: (id: Int, date: String), latest: (id: Int, date: String))? {
        let shots = entries.sorted { $0.recordedAt > $1.recordedAt }.compactMap { e in
            e.photos.first { $0.kind == "closeup" }.map { (id: $0.id, date: String(e.recordedAt.prefix(10))) }
        }
        guard shots.count >= 2 else { return nil }
        return (shots[1], shots[0])
    }
}
