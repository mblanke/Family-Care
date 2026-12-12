import SwiftUI

/// Mirrors the web's Gate(): Login or the role-appropriate shell.
struct RootView: View {
    @Environment(AppSession.self) private var session
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    // App-wide state lives here, above the `.id(scale)` rebuild, so changing the text size
    // keeps the current tab, the More path, the chosen person and any banner.
    @State private var banners = BannerCenter()
    @State private var nav = Navigator()
    @State private var people = PeopleStore()

    /// The user's size setting, raised when iOS accessibility text sizes are on.
    private var scale: FHScale {
        FHScale.effective(stored: session.user?.fontScale, role: session.user?.role, dynamicType: dynamicTypeSize)
    }

    var body: some View {
        sized(scale)
            .environment(banners)
            .environment(nav)
            .environment(people)
            .onChange(of: session.user?.id) {
                // After sign-out the next account starts from a clean slate. Only on sign-out:
                // the shell isn't on screen then, so nothing is still holding the old stores.
                guard session.user == nil else { return }
                nav = Navigator()
                people = PeopleStore()
                banners.dismiss()
            }
    }

    /// Touch-target size is a plain token read all over the app, so a size change sets the
    /// token and rebuilds the views below (`.id`). The state above survives the rebuild.
    private func sized(_ scale: FHScale) -> some View {
        FH.minTouch = scale.touch
        return content
            .environment(\.fhScale, scale.fontFactor * FHScale.accessibilityBoost(dynamicTypeSize))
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
