import SwiftUI

@main
struct FamilyHubApp: App {
    @State private var session = AppSession()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(session)
                .tint(FH.brand)
                .task { await session.restore() }
        }
    }
}
