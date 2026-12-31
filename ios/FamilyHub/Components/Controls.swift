import SwiftUI

enum ButtonVariant {
    case primary, confirm, secondary, danger
}

/// Big metal pill button (>=64pt touch target, text + optional icon — never colour alone).
struct BigButton: View {
    @Environment(\.isEnabled) private var isEnabled
    var title: String
    var icon: String?
    var variant: ButtonVariant = .primary
    var role: ButtonRole?
    var fullWidth: Bool = true
    var action: () -> Void

    var body: some View {
        Button(role: role, action: action) {
            HStack(spacing: 10) {
                if let icon { Image(systemName: icon).fontWeight(.bold) }
                Text(title)
            }
            .fhFont(.base, weight: .bold)
            .foregroundStyle(variant == .secondary ? FH.ink : Color.white)
            .padding(.horizontal, 24)
            .frame(maxWidth: fullWidth ? .infinity : nil, minHeight: FH.minTouch)
            .background {
                switch variant {
                case .primary: MetalSurface(tone: .brand)
                case .confirm: MetalSurface(tone: .confirm)
                case .danger: MetalSurface(tone: .danger)
                case .secondary: ChromeSurface()
                }
            }
            // Disabled: faded and flat, so it never looks tappable.
            .opacity(isEnabled ? 1 : 0.45)
            .saturation(isEnabled ? 1 : 0.2)
        }
        .buttonStyle(PressableStyle())
    }
}

/// Square chrome icon button (delete, previous/next, small actions).
struct IconButton: View {
    var systemName: String
    var label: String
    var size: CGFloat = FH.minTouch
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.system(size: 26, weight: .semibold))
                .foregroundStyle(FH.ink)
                .frame(width: size, height: size)
                .chrome(radius: 18)
        }
        .buttonStyle(PressableStyle())
        .accessibilityLabel(label)
    }
}

/// Segmented filter: chrome tray, the chosen option lit in brand metal.
struct SegControl: View {
    var options: [(value: String, label: String)]
    @Binding var selection: String

    var body: some View {
        HStack(spacing: 6) {
            ForEach(options, id: \.value) { option in
                let active = selection == option.value
                Button {
                    selection = option.value
                } label: {
                    Text(option.label)
                        .fhFont(.base, weight: .bold)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .foregroundStyle(active ? Color.white : FH.ink)
                        .padding(.horizontal, 12)
                        .frame(maxWidth: .infinity, minHeight: FH.minTouch - 8)
                        .background {
                            if active { MetalSurface(tone: .brand) }
                        }
                }
                .buttonStyle(PressableStyle())
                .accessibilityAddTraits(active ? [.isSelected] : [])
            }
        }
        .padding(6)
        .chrome()
        // A labelled group: callers' .accessibilityLabel names the tray, options stay buttons.
        .accessibilityElement(children: .contain)
    }
}

/// Big −/value/+ stepper used by grocery qty and BP entry. With an optional value it starts
/// empty ("—") and the first tap sets `start`; `typeable` lets the number be typed on a number pad;
/// `repeats` steps continuously while a button is held.
struct BigStepper: View {
    enum Size { case big, base }

    var label: String
    @Binding var value: Int?
    var range: ClosedRange<Int> = 1...999
    var size: Size = .big
    var showLabel: Bool = true
    var downLabel: String?
    var upLabel: String?
    var start: Int = 1
    var typeable = false
    var repeats = false

    @State private var typing = false
    @State private var typed = ""

    init(label: String, value: Binding<Int>, range: ClosedRange<Int> = 1...999, size: Size = .big,
         showLabel: Bool = true, downLabel: String? = nil, upLabel: String? = nil) {
        self.label = label
        self._value = Binding(get: { value.wrappedValue }, set: { if let v = $0 { value.wrappedValue = v } })
        self.range = range
        self.size = size
        self.showLabel = showLabel
        self.downLabel = downLabel
        self.upLabel = upLabel
        self.start = value.wrappedValue
    }

    init(label: String, optional value: Binding<Int?>, range: ClosedRange<Int>, start: Int) {
        self.label = label
        self._value = value
        self.range = range
        self.start = start
        self.typeable = true
        self.repeats = true
    }

    private var button: CGFloat { size == .big ? 80 : 68 }

    var body: some View {
        VStack(spacing: 8) {
            if showLabel && !label.isEmpty {
                Text(label).fhFont(.base, weight: .bold)
            }
            HStack(spacing: 8) {
                stepButton("minus", downLabel ?? "\(label) decrease") {
                    value = value.map { max(range.lowerBound, $0 - 1) } ?? start
                }
                number
                stepButton("plus", upLabel ?? "\(label) increase") {
                    value = value.map { min(range.upperBound, $0 + 1) } ?? start
                }
            }
        }
        .alert(label, isPresented: $typing) {
            TextField("Number", text: $typed).keyboardType(.numberPad)
            Button("Set") {
                if let parsed = Self.parse(typed, in: range) { value = parsed }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("Type a number from \(range.lowerBound) to \(range.upperBound).")
        }
    }

    @ViewBuilder
    private var number: some View {
        let text = Text(value.map(String.init) ?? "—")
            .fhDisplay(size == .big ? .huge : .big)
            .monospacedDigit()
            .foregroundStyle(FH.ink)
            .frame(minWidth: size == .big ? 96 : 56, minHeight: button)
        if typeable {
            Button {
                typed = value.map(String.init) ?? ""
                typing = true
            } label: {
                text.underline(value != nil, color: FH.ink.opacity(0.3))
            }
            .buttonStyle(PressableStyle())
            .accessibilityLabel("\(label): \(value.map(String.init) ?? "not set")")
            .accessibilityHint("Opens a number pad to type it")
        } else {
            text.accessibilityLabel("\(label) \(value.map(String.init) ?? "not set")")
        }
    }

    /// A typed number, or nil when it is not a whole number inside the range.
    static func parse(_ text: String, in range: ClosedRange<Int>) -> Int? {
        guard let n = Int(text.trimmingCharacters(in: .whitespaces)), range.contains(n) else { return nil }
        return n
    }

    private func stepButton(_ icon: String, _ a11y: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon)
                .font(.system(size: 30, weight: .bold))
                .foregroundStyle(FH.ink)
                .frame(width: button, height: button)
                .chrome(radius: size == .big ? 22 : 18)
        }
        .buttonStyle(PressableStyle())
        .buttonRepeatBehavior(repeats ? .enabled : .disabled)
        .accessibilityLabel(a11y)
    }
}

/// 72pt check square: chrome when open, confirm metal with a check when done.
struct CheckSquare: View {
    var done: Bool
    var itemName: String
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            ZStack {
                if done {
                    MetalSurface(tone: .confirm, radius: FH.squareRadius)
                    Image(systemName: "checkmark")
                        .font(.system(size: 34, weight: .heavy))
                        .foregroundStyle(Color.white)
                } else {
                    ChromeSurface(radius: FH.squareRadius)
                }
            }
            .frame(width: 72, height: 72)
        }
        .buttonStyle(PressableStyle())
        .accessibilityLabel(done ? "Mark \(itemName) not done" : "Mark \(itemName) done")
        .accessibilityAddTraits(done ? [.isSelected] : [])
    }
}

/// Person chip: the person's colour as a ring and dot beside the name (colour + name, never colour alone).
struct PersonBadge: View {
    var person: Person?
    var forBoth: Bool = false

    private var color: Color { forBoth ? FH.brand : FH.personColor(person) }

    var body: some View {
        HStack(spacing: 8) {
            Circle()
                .fill(color)
                .frame(width: 14, height: 14)
            Text(forBoth ? "Everyone" : (person?.name ?? ""))
                .fhFont(.small, weight: .bold)
                .foregroundStyle(FH.ink)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .background(Capsule().fill(Color.white.opacity(0.7)))
        .overlay(Capsule().strokeBorder(color, lineWidth: 2))
    }
}

/// Small chrome chip: time of an appointment, a dose, a role.
struct Chip: View {
    var text: String
    var systemImage: String?
    var display: Bool = false

    var body: some View {
        HStack(spacing: 6) {
            if let systemImage { Image(systemName: systemImage) }
            Text(text)
        }
        .modifier(ChipFont(display: display))
        .foregroundStyle(FH.ink)
        .padding(.horizontal, 14)
        .frame(minHeight: 48)
        .chrome(radius: 16)
    }

    private struct ChipFont: ViewModifier {
        var display: Bool
        @ViewBuilder
        func body(content: Content) -> some View {
            if display { content.fhDisplay(.big) } else { content.fhFont(.small, weight: .bold) }
        }
    }
}

/// Glass card container used across screens, with an optional heading.
struct Card<Content: View>: View {
    var title: String?
    var icon: String?
    /// Optional domain tint (hospital, medication, note…) instead of plain glass.
    var tint: FH.Tint?
    @ViewBuilder var content: Content

    init(title: String? = nil, icon: String? = nil, tint: FH.Tint? = nil, @ViewBuilder content: () -> Content) {
        self.title = title
        self.icon = icon
        self.tint = tint
        self.content = content()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let title {
                HStack(spacing: 8) {
                    if let icon { Image(systemName: icon) }
                    Text(title)
                }
                .fhFont(.base, weight: .bold)
                .foregroundStyle(tint?.ink ?? FH.inkSoft)
                .accessibilityAddTraits(.isHeader)
            }
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(20)
        .background {
            if let tint {
                let shape = RoundedRectangle(cornerRadius: FH.cardRadius, style: .continuous)
                shape.fill(tint.bg)
                    .overlay(shape.strokeBorder(tint.border, lineWidth: 1.5))
                    .shadow(color: FH.ink.opacity(0.08), radius: 14, x: 0, y: 8)
            } else {
                GlassSurface(radius: FH.cardRadius)
            }
        }
    }
}

/// Tappable filter / quick-action chip: chrome, or brand metal when selected.
struct FilterChip: View {
    var title: String
    var icon: String?
    var selected: Bool = false
    var action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                if let icon { Image(systemName: icon) }
                Text(title)
            }
            .fhFont(.small, weight: .bold)
            .foregroundStyle(selected ? Color.white : FH.ink)
            .padding(.horizontal, 16)
            .frame(minHeight: 52)
            .background {
                if selected { MetalSurface(tone: .brand) } else { ChromeSurface() }
            }
        }
        .buttonStyle(PressableStyle())
        .accessibilityAddTraits(selected ? [.isSelected] : [])
    }
}

/// Shown when a screen could not load, with a retry. Replaces silent empty screens.
struct LoadFailedCard: View {
    var retry: () async -> Void

    var body: some View {
        Card {
            InlineError(text: "Couldn't reach the server.")
            BigButton(title: "Try again", icon: "arrow.clockwise", variant: .secondary, fullWidth: false) {
                Task { await retry() }
            }
        }
    }
}

/// A soft white row inside a card.
struct Well<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 8) { content }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(14)
            .well()
    }
}

/// Screen heading in Sora, matching the web's big headings.
struct ScreenHeading: View {
    var text: String
    var sub: String?

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 14) {
            Text(text)
                .fhDisplay(.title)
                .accessibilityAddTraits(.isHeader)
            if let sub {
                Text(sub).fhFont(.base).foregroundStyle(FH.inkSoft)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Brand-metal "Needs a ride" badge.
struct RideBadge: View {
    var driver: String?
    private var text: String { driver.map { "\($0) is driving" } ?? "Needs a ride" }

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: "car.fill")
            Text(text)
        }
        .fhFont(.small, weight: .bold)
        .foregroundStyle(Color.white)
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .metal(.brand)
        .accessibilityLabel(text)
    }
}

/// One label and look for every "share a PDF" control (BP, wounds, staff summary).
struct PDFShareButton: View {
    var url: URL

    var body: some View {
        ShareLink(item: url) {
            Label("Share PDF for staff", systemImage: "square.and.arrow.up")
                .fhFont(.base, weight: .bold)
                .foregroundStyle(FH.ink)
                .padding(.horizontal, 24)
                .frame(maxWidth: .infinity, minHeight: FH.minTouch)
                .chrome()
        }
        .buttonStyle(PressableStyle())
    }
}

/// Shared form-sheet behaviour: Cancel asks before throwing away changes, swipe-down is
/// blocked while there are changes, and an optional big Save sits in thumb reach at the bottom
/// (the toolbar Save stays). Put it inside the sheet's NavigationStack.
struct FormSheetGuard: ViewModifier {
    @Environment(\.dismiss) private var dismiss
    var hasChanges: Bool
    var saveTitle: String?
    var canSave = true
    var onSave: () -> Void = {}
    var onDiscard: () -> Void = {}
    @State private var confirmDiscard = false

    func body(content: Content) -> some View {
        content
            .interactiveDismissDisabled(hasChanges)
            .safeAreaInset(edge: .bottom) {
                if let saveTitle {
                    BigButton(title: saveTitle, icon: "checkmark", variant: .confirm, action: onSave)
                        .disabled(!canSave)
                        .padding(.horizontal, 16)
                        .padding(.vertical, 10)
                        .background(.bar)
                }
            }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        if hasChanges { confirmDiscard = true } else { onDiscard(); dismiss() }
                    }
                }
            }
            .confirmationDialog("Discard your changes?", isPresented: $confirmDiscard, titleVisibility: .visible) {
                Button("Discard changes", role: .destructive) { onDiscard(); dismiss() }
                Button("Keep editing", role: .cancel) {}
            }
    }
}

extension View {
    /// Cancel-with-confirm and swipe-down guard only.
    func formSheetGuard(hasChanges: Bool, onDiscard: @escaping () -> Void = {}) -> some View {
        modifier(FormSheetGuard(hasChanges: hasChanges, onDiscard: onDiscard))
    }

    /// The guard plus a big Save at the bottom; the trailing closure is the save action.
    func formSheetGuard(hasChanges: Bool, saveTitle: String, canSave: Bool = true,
                        onDiscard: @escaping () -> Void = {}, onSave: @escaping () -> Void) -> some View {
        modifier(FormSheetGuard(hasChanges: hasChanges, saveTitle: saveTitle, canSave: canSave,
                                onSave: onSave, onDiscard: onDiscard))
    }
}
