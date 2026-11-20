import SwiftUI

/// Mirrors the web's Gate(): Login or the role-appropriate shell.
struct RootView: View {
    @Environment(AppSession.self) private var session
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    /// The user's size setting, raised when iOS accessibility text sizes are on.
    private var scale: FHScale {
        FHScale.effective(stored: session.user?.fontScale, role: session.user?.role, dynamicType: dynamicTypeSize)
    }

    var body: some View {
        sized(scale)
    }

    /// Touch-target size is a plain token read all over the app, so a size change sets the
    /// token and rebuilds the tree (`.id`) rather than threading a value through every view.
    private func sized(_ scale: FHScale) -> some View {
        FH.minTouch = scale.touch
        return content
            .environment(\.fhScale, scale.fontFactor)
            .id(scale)
    }

    @ViewBuilder
    private var content: some View {
        if session.checking {
            ProgressView()
        } else if !session.isLoggedIn {
            LoginView()
        } else {
            AppShellView()
        }
    }
}
