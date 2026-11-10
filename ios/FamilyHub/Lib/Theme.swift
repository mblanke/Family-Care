import SwiftUI

/// Design tokens from frontend/tailwind.config.ts and the accessibility rules in
/// docs/superpowers/plans/2026-06-22-family-hub-overview.md:
/// base text 20px (big 28 / huge 40), touch targets ≥60pt, never color alone.
enum FH {
    // Light-only palette, mirrored from frontend/src/index.css :root (Daylight Board).
    static let ink = Color(h: 215, s: 19, l: 11)
    static let paper = Color.white
    static let canvas = Color(h: 197, s: 33, l: 95)        // pale sky page background
    static let brand = Color(h: 193, s: 84, l: 30)
    static let secondary = Color(h: 199, s: 26, l: 92)     // secondary buttons / chips
    static let border = Color(h: 199, s: 26, l: 85)
    static let mutedInk = Color(h: 215, s: 12, l: 38)
    static let highlight = Color(h: 22, s: 92, l: 52)
    static let dad = Color(h: 216, s: 88, l: 52)
    static let mom = Color(h: 265, s: 90, l: 70)
    static let confirm = Color(h: 142, s: 64, l: 30)
    static let danger = Color(h: 0, s: 72, l: 42)
    static let radius: CGFloat = 16

    /// Domain tints (background / border / ink), same triplets as the web board.
    struct Tint {
        var bg: Color, border: Color, ink: Color
        static let appt = Tint(bg: Color(h: 216, s: 55, l: 95), border: Color(h: 216, s: 45, l: 84), ink: Color(h: 216, s: 62, l: 40))
        static let med = Tint(bg: Color(h: 193, s: 48, l: 93), border: Color(h: 193, s: 42, l: 79), ink: Color(h: 193, s: 78, l: 27))
        static let bill = Tint(bg: Color(h: 142, s: 40, l: 94), border: Color(h: 142, s: 32, l: 79), ink: Color(h: 142, s: 55, l: 26))
        static let fete = Tint(bg: Color(h: 38, s: 78, l: 93), border: Color(h: 38, s: 60, l: 76), ink: Color(h: 30, s: 72, l: 34))
        static let note = Tint(bg: Color(h: 265, s: 45, l: 95), border: Color(h: 265, s: 35, l: 85), ink: Color(h: 265, s: 42, l: 42))
        /// Hospital / needs-attention: warm, from the web's highlight hue.
        static let care = Tint(bg: Color(h: 22, s: 90, l: 95), border: Color(h: 22, s: 70, l: 80), ink: Color(h: 22, s: 80, l: 32))
        static let plain = Tint(bg: .white, border: FH.border, ink: FH.ink)
    }

    static let baseSize: CGFloat = 20
    static let bigSize: CGFloat = 28
    static let hugeSize: CGFloat = 40
    static let minTouch: CGFloat = 60

    static func personColor(_ person: Person?) -> Color {
        guard let person, let value = UInt32(person.color.dropFirst(), radix: 16) else { return brand }
        return Color(hex: value)
    }
}

extension Color {
    /// CSS-style HSL (degrees, percent, percent) so tokens can be copied from the web verbatim.
    init(h: Double, s: Double, l: Double) {
        let s = s / 100, l = l / 100
        let c = (1 - abs(2 * l - 1)) * s
        let hp = (h.truncatingRemainder(dividingBy: 360)) / 60
        let x = c * (1 - abs(hp.truncatingRemainder(dividingBy: 2) - 1))
        let (r, g, b): (Double, Double, Double)
        switch hp {
        case 0..<1: (r, g, b) = (c, x, 0)
        case 1..<2: (r, g, b) = (x, c, 0)
        case 2..<3: (r, g, b) = (0, c, x)
        case 3..<4: (r, g, b) = (0, x, c)
        case 4..<5: (r, g, b) = (x, 0, c)
        default: (r, g, b) = (c, 0, x)
        }
        let m = l - c / 2
        self.init(red: r + m, green: g + m, blue: b + m)
    }

    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

// MARK: - Font scale ("normal" | "large" ≈ web's 16 → 22.5px root bump, i.e. ×1.4)

private struct FontScaleKey: EnvironmentKey {
    static let defaultValue: CGFloat = 1
}

extension EnvironmentValues {
    var fhScale: CGFloat {
        get { self[FontScaleKey.self] }
        set { self[FontScaleKey.self] = newValue }
    }
}

/// Scaled text helper: `.fhFont(.base)` etc., multiplied by the user's font scale.
enum FHTextStyle {
    case base, big, huge, small

    var size: CGFloat {
        switch self {
        case .small: return 16
        case .base: return FH.baseSize
        case .big: return FH.bigSize
        case .huge: return FH.hugeSize
        }
    }
}

private struct FHFont: ViewModifier {
    @Environment(\.fhScale) private var scale
    let style: FHTextStyle
    let weight: Font.Weight

    func body(content: Content) -> some View {
        content.font(.system(size: style.size * scale, weight: weight))
    }
}

extension View {
    func fhFont(_ style: FHTextStyle, weight: Font.Weight = .regular) -> some View {
        modifier(FHFont(style: style, weight: weight))
    }
}
