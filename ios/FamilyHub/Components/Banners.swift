import SwiftUI

/// Full-width banners, mirroring Confirmation.tsx (green, ~6s) and ErrorBanner.tsx
/// (red). Big, text + icon. Errors stay until dismissed so an older reader never
/// misses one because it vanished.
@Observable
@MainActor
final class BannerCenter {
    struct Banner: Equatable {
        var text: String
        var isError: Bool
        var canUndo = false
    }

    var current: Banner?
    /// Kept outside `Banner` so the banner stays Equatable for its animation.
    private var undoAction: (() async -> Void)?
    /// Bumped on every banner so the shell can play a matching haptic.
    private(set) var confirmCount = 0
    private(set) var errorCount = 0
    private var hideTask: Task<Void, Never>?

    /// Green confirmation. With `undo`, the banner offers Undo and stays about 10 seconds.
    func confirm(_ text: String, undo: (() async -> Void)? = nil) {
        confirmCount += 1
        show(Banner(text: text, isError: false, canUndo: undo != nil), seconds: undo == nil ? 6 : 10, undo: undo)
    }
    func error(_ text: String) { errorCount += 1; show(Banner(text: text, isError: true), seconds: nil, undo: nil) }
    func dismiss() {
        hideTask?.cancel()
        undoAction = nil
        current = nil
    }

    func undo() {
        let action = undoAction
        dismiss()
        if let action { Task { await action() } }
    }

    private func show(_ banner: Banner, seconds: Double?, undo: (() async -> Void)?) {
        hideTask?.cancel()
        current = banner
        undoAction = undo
        // Banners appear without focus moving, so read them out for VoiceOver users.
        AccessibilityNotification.Announcement(banner.text + (undo == nil ? "" : ". Undo is available.")).post()
        guard let seconds else { return }
        hideTask = Task { [weak self] in
            try? await Task.sleep(for: .seconds(seconds))
            guard !Task.isCancelled else { return }
            self?.current = nil
            self?.undoAction = nil
        }
    }
}

struct BannerOverlay: ViewModifier {
    @Environment(BannerCenter.self) private var banners

    func body(content: Content) -> some View {
        content.overlay(alignment: .top) {
            if let banner = banners.current {
                let tone: MetalTone = banner.isError ? .danger : .confirm
                HStack(spacing: 14) {
                    Image(systemName: banner.isError ? "exclamationmark.triangle.fill" : "checkmark")
                        .font(.system(size: 30, weight: .heavy))
                        .accessibilityHidden(true)
                    Text(banner.text)
                        .fhFont(.big, weight: .bold)
                    if banner.canUndo {
                        Spacer(minLength: 0)
                        Button {
                            banners.undo()
                        } label: {
                            Text("Undo")
                                .fhFont(.small, weight: .bold)
                                .foregroundStyle(FH.ink)
                                .padding(.horizontal, 18)
                                .frame(minHeight: 52)
                                .chrome()
                        }
                        .buttonStyle(PressableStyle())
                    }
                    if banner.isError {
                        Button {
                            banners.dismiss()
                        } label: {
                            Text("Dismiss")
                                .fhFont(.small, weight: .bold)
                                .foregroundStyle(FH.ink)
                                .padding(.horizontal, 18)
                                .frame(minHeight: 52)
                                .chrome()
                        }
                        .buttonStyle(PressableStyle())
                    }
                }
                .foregroundStyle(Color.white)
                .padding(.horizontal, 20)
                .padding(.vertical, 14)
                .frame(maxWidth: .infinity, minHeight: FH.minTouch)
                .background(
                    LinearGradient(stops: [
                        .init(color: tone.light, location: 0),
                        .init(color: tone.base, location: 0.3),
                        .init(color: tone.dark, location: 1),
                    ], startPoint: .top, endPoint: .bottom)
                    .clipShape(UnevenRoundedRectangle(bottomLeadingRadius: FH.cardRadius, bottomTrailingRadius: FH.cardRadius))
                    .shadow(color: tone.dark.opacity(0.35), radius: 16, x: 0, y: 10)
                )
                .transition(.move(edge: .top).combined(with: .opacity))
                // .contain, not .combine, so Undo and Dismiss stay reachable as buttons.
                .accessibilityElement(children: .contain)
            }
        }
        .animation(.easeInOut(duration: 0.2), value: banners.current)
    }
}

extension View {
    func bannerOverlay() -> some View { modifier(BannerOverlay()) }
}
