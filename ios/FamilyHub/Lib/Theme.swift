import SwiftUI
import UIKit

/// Design tokens mirroring frontend/tailwind.config.ts and frontend/src/index.css
/// ("liquid metal", senior-first). Rules that still hold: big text, touch targets
/// >= 64pt (48pt in the Compact size), text + icon (never colour alone), person colour always beside the name.
enum FH {
    // Ink and ground
    static let ink = Color(hex: 0x0F1720)        // 16:1 on glass
    static let inkSoft = Color(hex: 0x3B4652)    // secondary text, 8:1 on glass
    static let paper = Color.white
    static let ground = Color(hex: 0xE6E9EE)     // flat fallback for the platinum ground

    // Brand teal metal (white text stays >= 4.5:1 on every band)
    static let brand = Color(hex: 0x0E7490)
    static let brandLight = Color(hex: 0x0F7F9D)
    static let brandDark = Color(hex: 0x0A5570)
    static let brandEdge = Color(hex: 0x084B5E)

    static let confirm = Color(hex: 0x1A7F37)
    static let confirmLight = Color(hex: 0x22883F)
    static let confirmDark = Color(hex: 0x145F2A)
    static let confirmEdge = Color(hex: 0x0F4F22)

    static let danger = Color(hex: 0xB3261E)
    static let dangerLight = Color(hex: 0xC4362C)
    static let dangerDark = Color(hex: 0x8D1D17)
    static let dangerEdge = Color(hex: 0x6E1511)

    // People (the API sends each person's colour; these are the seed defaults)
    static let dad = Color(hex: 0x1F6FEB)
    static let mom = Color(hex: 0x8A5CF0)

    /// Soft domain tints for cards that need to stand out on the platinum ground
    /// (background / border / ink). Always paired with an icon and a label.
    struct Tint {
        var bg: Color, border: Color, ink: Color
        static let care = Tint(bg: Color(hex: 0xFFF1E8), border: Color(hex: 0xF0C3A3), ink: Color(hex: 0x93441A)) // hospital, falls
        static let appt = Tint(bg: Color(hex: 0xEAF0FB), border: Color(hex: 0xC8D6EE), ink: Color(hex: 0x274F9F))
        static let med = Tint(bg: Color(hex: 0xE6F3F7), border: Color(hex: 0xB5D8E2), ink: Color(hex: 0x0F6278))
        static let bill = Tint(bg: Color(hex: 0xEAF5EE), border: Color(hex: 0xBBD9C4), ink: Color(hex: 0x1E6736))
        static let fete = Tint(bg: Color(hex: 0xFBF1DE), border: Color(hex: 0xE8CF9B), ink: Color(hex: 0x955C18))
        static let note = Tint(bg: Color(hex: 0xF1EDFA), border: Color(hex: 0xD6CCEC), ink: Color(hex: 0x5B3E98))
    }

    // Type scale (points, before the user's Larger-text multiplier)
    static let smallSize: CGFloat = 18
    static let baseSize: CGFloat = 22
    static let bigSize: CGFloat = 30
    static let titleSize: CGFloat = 32
    static let hugeSize: CGFloat = 48

    // Shape
    /// Minimum touch target for the current size setting: 64pt, or 48pt in Compact.
    /// RootView sets it (and rebuilds the tree) whenever the size changes.
    nonisolated(unsafe) static var minTouch: CGFloat = 64
    static let cardRadius: CGFloat = 28
    static let wellRadius: CGFloat = 22
    static let squareRadius: CGFloat = 20
    static let fieldRadius: CGFloat = 20
    static let pillRadius: CGFloat = 999

    // Bundled fonts (ios/FamilyHub/Fonts, registered via UIAppFonts in project.yml)
    static let bodyFont = "AtkinsonHyperlegible-Regular"
    static let bodyBoldFont = "AtkinsonHyperlegible-Bold"
    static let displayFont = "Sora-Bold"
    static let displaySemiFont = "Sora-SemiBold"

    static func personColor(_ person: Person?) -> Color {
        guard let person, let value = UInt32(person.color.dropFirst(), radix: 16) else { return brand }
        return Color(hex: value)
    }

    /// Resolves a text style to a bundled font, falling back to the system font if
    /// the custom face is missing so the app never renders blank text.
    static func font(_ style: FHTextStyle, weight: Font.Weight, display: Bool, scale: CGFloat) -> Font {
        let size = style.size * scale
        let bold = weight == .semibold || weight == .bold || weight == .heavy || weight == .black
        let useDisplay = display || style == .huge || style == .title
        let name = useDisplay ? (bold ? displayFont : displaySemiFont) : (bold ? bodyBoldFont : bodyFont)
        if UIFont(name: name, size: size) != nil {
            return .custom(name, fixedSize: size)
        }
        return .system(size: size, weight: weight, design: useDisplay ? .rounded : .default)
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }
}

// MARK: - Size scale ("compact" | "normal" | "large"), shared with the web's root font-size bump

/// One setting drives text size and touch-target size.
enum FHScale: String, CaseIterable, Comparable {
    case compact, normal, large

    /// Multiplier applied to every `fhFont` size (compact ~17pt base, normal 22pt, large ~31pt).
    var fontFactor: CGFloat {
        switch self {
        case .compact: return 0.78
        case .normal: return 1.0
        case .large: return 1.4
        }
    }

    /// Minimum touch target: 48pt in compact, the accessible 64pt otherwise.
    var touch: CGFloat { self == .compact ? 48 : 64 }

    var label: String {
        switch self {
        case .compact: return "Compact"
        case .normal: return "Standard"
        case .large: return "Large"
        }
    }

    /// Sizes offered in the text-size menu. Parents get the accessible sizes only.
    static func choices(for role: Role?) -> [FHScale] {
        role == .parent ? [.normal, .large] : allCases
    }

    /// Extra growth past Large for the iOS accessibility text sizes (AX1-AX5), so text keeps
    /// scaling instead of stopping at 1.4x. Applied on top of `fontFactor`.
    static func accessibilityBoost(_ size: DynamicTypeSize) -> CGFloat {
        switch size {
        case .accessibility1: return 1.1
        case .accessibility2: return 1.2
        case .accessibility3: return 1.3
        case .accessibility4: return 1.4
        case .accessibility5: return 1.5
        default: return 1
        }
    }

    private var rank: Int { Self.allCases.firstIndex(of: self)! }
    static func < (a: FHScale, b: FHScale) -> Bool { a.rank < b.rank }

    /// Size for accounts with no usable stored setting: parents get the accessible layout.
    static func roleDefault(_ role: Role?) -> FHScale { role == .parent ? .normal : .compact }

    /// The stored setting, raised (never lowered) when iOS text-size accessibility is on:
    /// xxLarge and up means at least Standard; the accessibility sizes (AX1+) mean Large.
    static func effective(stored: String?, role: Role?, dynamicType: DynamicTypeSize) -> FHScale {
        let chosen = stored.flatMap(FHScale.init(rawValue:)) ?? roleDefault(role)
        let roleFloor: FHScale = role == .parent ? .normal : .compact
        let floor: FHScale = dynamicType.isAccessibilitySize ? .large
            : (dynamicType >= .xxLarge ? .normal : .compact)
        return max(chosen, floor, roleFloor)
    }
}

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
    case small, base, big, title, huge

    var size: CGFloat {
        switch self {
        case .small: return FH.smallSize
        case .base: return FH.baseSize
        case .big: return FH.bigSize
        case .title: return FH.titleSize
        case .huge: return FH.hugeSize
        }
    }
}

private struct FHFont: ViewModifier {
    @Environment(\.fhScale) private var scale
    let style: FHTextStyle
    let weight: Font.Weight
    let display: Bool

    func body(content: Content) -> some View {
        content.font(FH.font(style, weight: weight, display: display, scale: scale))
    }
}

extension View {
    /// Body text in Atkinson Hyperlegible. `.title` and `.huge` always use Sora.
    func fhFont(_ style: FHTextStyle, weight: Font.Weight = .regular) -> some View {
        modifier(FHFont(style: style, weight: weight, display: false))
    }

    /// Sora at any size: headings, time chips, big numerals.
    func fhDisplay(_ style: FHTextStyle, weight: Font.Weight = .bold) -> some View {
        modifier(FHFont(style: style, weight: weight, display: true))
    }
}
