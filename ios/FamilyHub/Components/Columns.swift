import SwiftUI

/// When a screen may lay its cards out side by side (iPad held sideways).
enum WideLayout {
    /// Narrowest content area, at the Standard text size, that still fits two readable columns.
    static let minWidth: CGFloat = 760

    /// Two columns only when the content area is wider than it is tall and wide enough for
    /// the current text size. Bigger text needs more room, so Large stays in one column.
    static func isWide(width: CGFloat, height: CGFloat, fontFactor: CGFloat) -> Bool {
        guard width > 0, height > 0, fontFactor > 0 else { return false }
        return width > height && width / fontFactor >= minWidth
    }

    /// Rows of at most `columns` items, in reading order.
    static func rows(count: Int, columns: Int) -> [Range<Int>] {
        guard count > 0, columns > 0 else { return [] }
        return stride(from: 0, to: count, by: columns).map { $0..<min($0 + columns, count) }
    }
}

private struct WideKey: EnvironmentKey {
    static let defaultValue = false
}

extension EnvironmentValues {
    /// True when the screen has room for two columns. Set once by the app shell.
    var fhWide: Bool {
        get { self[WideKey.self] }
        set { self[WideKey.self] = newValue }
    }
}

/// One column, or rows of equal-width columns when `wide`. Empty children take no space,
/// so a missing section never leaves a blank half. A property change (rotation) keeps the
/// children's identity and state, unlike swapping an HStack for a VStack.
struct ColumnsLayout: Layout {
    var wide: Bool
    var spacing: CGFloat = 20
    var columns = 2
    /// With exactly three children: in landscape the third sits under the first (left column)
    /// and the second fills the right column. One column keeps the written order.
    var tailUnderFirst = false

    private struct Frame {
        var index: Int
        var origin: CGPoint
        var width: CGFloat
    }

    private func arrange(width: CGFloat, subviews: Subviews) -> (frames: [Frame], height: CGFloat) {
        let visible = subviews.indices.filter {
            subviews[$0].sizeThatFits(ProposedViewSize(width: width, height: nil)).height > 0
        }
        if wide, tailUnderFirst, subviews.count == 3, visible.contains(1), visible.count > 1 {
            let columnWidth = (width - spacing) / 2
            var frames: [Frame] = []
            var left: CGFloat = 0
            for index in [0, 2] where visible.contains(index) {
                if left > 0 { left += spacing }
                frames.append(Frame(index: index, origin: CGPoint(x: 0, y: left), width: columnWidth))
                left += subviews[index].sizeThatFits(ProposedViewSize(width: columnWidth, height: nil)).height
            }
            frames.append(Frame(index: 1, origin: CGPoint(x: columnWidth + spacing, y: 0), width: columnWidth))
            let right = subviews[1].sizeThatFits(ProposedViewSize(width: columnWidth, height: nil)).height
            return (frames, max(left, right))
        }
        let perRow = wide ? max(1, columns) : 1
        let columnWidth = perRow == 1 || visible.count == 1
            ? width
            : (width - spacing * CGFloat(perRow - 1)) / CGFloat(perRow)
        var frames: [Frame] = []
        var y: CGFloat = 0
        for row in WideLayout.rows(count: visible.count, columns: perRow) {
            if y > 0 { y += spacing }
            var rowHeight: CGFloat = 0
            for (column, slot) in row.enumerated() {
                let index = visible[slot]
                let size = subviews[index].sizeThatFits(ProposedViewSize(width: columnWidth, height: nil))
                frames.append(Frame(index: index,
                                    origin: CGPoint(x: CGFloat(column) * (columnWidth + spacing), y: y),
                                    width: columnWidth))
                rowHeight = max(rowHeight, size.height)
            }
            y += rowHeight
        }
        return (frames, y)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.replacingUnspecifiedDimensions(by: .zero).width
        guard width.isFinite, width > 0 else { return .zero }
        return CGSize(width: width, height: arrange(width: width, subviews: subviews).height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let frames = arrange(width: bounds.width, subviews: subviews).frames
        let placed = Set(frames.map(\.index))
        for frame in frames {
            subviews[frame.index].place(
                at: CGPoint(x: bounds.minX + frame.origin.x, y: bounds.minY + frame.origin.y),
                anchor: .topLeading,
                proposal: ProposedViewSize(width: frame.width, height: nil))
        }
        for index in subviews.indices where !placed.contains(index) {
            subviews[index].place(at: bounds.origin, anchor: .topLeading, proposal: .zero)
        }
    }
}

/// Two groups of cards: stacked on a phone or a portrait iPad, side by side in landscape.
struct Columns<Leading: View, Trailing: View>: View {
    @Environment(\.fhWide) private var wide
    var spacing: CGFloat = 20
    @ViewBuilder var leading: Leading
    @ViewBuilder var trailing: Trailing

    var body: some View {
        ColumnsLayout(wide: wide, spacing: spacing) {
            VStack(alignment: .leading, spacing: spacing) { leading }
            VStack(alignment: .leading, spacing: spacing) { trailing }
        }
    }
}

/// Three groups that read top to bottom on a phone. In landscape the middle group (usually the
/// long list) takes the right column and the last group moves under the first on the left.
struct SplitColumns<Leading: View, Trailing: View, Tail: View>: View {
    @Environment(\.fhWide) private var wide
    var spacing: CGFloat = 20
    @ViewBuilder var leading: Leading
    @ViewBuilder var trailing: Trailing
    @ViewBuilder var tail: Tail

    var body: some View {
        ColumnsLayout(wide: wide, spacing: spacing, tailUnderFirst: true) {
            VStack(alignment: .leading, spacing: spacing) { leading }
            VStack(alignment: .leading, spacing: spacing) { trailing }
            VStack(alignment: .leading, spacing: spacing) { tail }
        }
    }
}

/// A run of similar cards (days, contacts): a list on a phone, a two-across grid in landscape.
struct CardGrid<Content: View>: View {
    @Environment(\.fhWide) private var wide
    var spacing: CGFloat = 20
    @ViewBuilder var content: Content

    var body: some View {
        ColumnsLayout(wide: wide, spacing: spacing) { content }
    }
}

/// Chips that wrap onto the next line instead of scrolling sideways off a narrow screen.
struct FlowLayout: Layout {
    var spacing: CGFloat = 8

    /// Origin of each item, wrapping when the next one would pass `width`.
    static func positions(sizes: [CGSize], width: CGFloat, spacing: CGFloat) -> (points: [CGPoint], height: CGFloat) {
        var points: [CGPoint] = []
        var x: CGFloat = 0, y: CGFloat = 0, lineHeight: CGFloat = 0
        for size in sizes {
            if x > 0 && x + size.width > width {
                x = 0
                y += lineHeight + spacing
                lineHeight = 0
            }
            points.append(CGPoint(x: x, y: y))
            x += size.width + spacing
            lineHeight = max(lineHeight, size.height)
        }
        return (points, sizes.isEmpty ? 0 : y + lineHeight)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        let sizes = subviews.map { $0.sizeThatFits(ProposedViewSize(width: width, height: nil)) }
        let result = Self.positions(sizes: sizes, width: width, spacing: spacing)
        let used = width.isFinite ? width : (sizes.map(\.width).reduce(0, +) + spacing * CGFloat(max(0, sizes.count - 1)))
        return CGSize(width: used, height: result.height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let sizes = subviews.map { $0.sizeThatFits(ProposedViewSize(width: bounds.width, height: nil)) }
        let points = Self.positions(sizes: sizes, width: bounds.width, spacing: spacing).points
        for (index, subview) in subviews.enumerated() {
            subview.place(at: CGPoint(x: bounds.minX + points[index].x, y: bounds.minY + points[index].y),
                          anchor: .topLeading, proposal: ProposedViewSize(sizes[index]))
        }
    }
}
