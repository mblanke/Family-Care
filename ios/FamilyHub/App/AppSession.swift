import SwiftUI

/// Auth + app-wide state, mirroring the web's AuthProvider/fontScale context.
@Observable
@MainActor
final class AppSession {
    var user: User?
    var appDisplayName = "Family Hub"
    var checking = true

    var isLoggedIn: Bool { user != nil }
    var role: Role { user?.role ?? .parent }
    var canEditSchedule: Bool { role == .admin || role == .family }
    var isAdmin: Bool { role == .admin }
    /// The size the user picked (or their role default); RootView may raise it for iOS accessibility.
    var storedScale: FHScale { FHScale.effective(stored: user?.fontScale, role: user?.role, dynamicType: .large) }

    init() {
        APIClient.shared.onAuthExpired = { [weak self] in
            self?.user = nil
        }
    }

    /// On launch: if a session cookie (or stored credentials) still works, skip login.
    func restore() async {
        defer { checking = false }
        guard !APIClient.shared.serverURL.isEmpty else { return }
        if let me: MeOut = try? await APIClient.shared.get("/api/auth/me") {
            user = me.user
            appDisplayName = me.appDisplayName
        }
    }

    func login(server: String, username: String, password: String) async throws {
        let previous = APIClient.shared.serverURL
        APIClient.shared.serverURL = server
        do {
            try await APIClient.shared.login(username: username, password: password)
        } catch {
            APIClient.shared.serverURL = previous   // keep a failed address from becoming the re-login target
            throw error
        }
        Keychain.saveCredentials(username: username, password: password, server: server)
        let me: MeOut = try await APIClient.shared.get("/api/auth/me")
        user = me.user
        appDisplayName = me.appDisplayName
    }

    func logout() async {
        await APIClient.shared.logout()
        // Drop the session cookie locally too: the server call may have failed (offline).
        if let url = URL(string: APIClient.shared.serverURL) {
            HTTPCookieStorage.shared.cookies(for: url)?.forEach(HTTPCookieStorage.shared.deleteCookie)
        }
        Keychain.delete()
        Drafts.clearAll()   // a shared iPad must not show the next person someone else's draft
        user = nil
    }

    func setFontScale(_ next: FHScale) async {
        guard var u = user, u.fontScale != next.rawValue else { return }
        struct FontIn: Encodable { var fontScale: String }
        do {
            let _: OkOut = try await APIClient.shared.put("/api/auth/me/font-scale", FontIn(fontScale: next.rawValue))
            u.fontScale = next.rawValue
            user = u
        } catch {
            // The size is cosmetic; ignore failures silently like the web does.
        }
    }
}
