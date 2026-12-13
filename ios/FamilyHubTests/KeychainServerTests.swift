import XCTest
@testable import FamilyHub

/// Stored credentials remember the server that accepted them (audit X-94c784548e).
final class KeychainServerTests: XCTestCase {
    override func tearDown() { Keychain.delete() }

    func testCredentialsKeepTheirServer() {
        Keychain.saveCredentials(username: "u", password: "p", server: "https://family.example")
        let c = Keychain.loadCredentials()
        XCTAssertEqual(c?.username, "u")
        XCTAssertEqual(c?.server, "https://family.example")
        XCTAssertNotEqual(c?.server, "https://attacker.example")
    }
}

/// Audit F-af93949e5f / F-e2863314ac: https only, and sign-out clears the session cookie.
final class LowFindingsTests: XCTestCase {
    func testServerAddressIsHttpsOnly() {
        XCTAssertEqual(LoginView.cleanServer(" atlas.tail8d54ec.ts.net/ "), "https://atlas.tail8d54ec.ts.net")
        XCTAssertEqual(LoginView.cleanServer("https://family.example"), "https://family.example")
        XCTAssertNil(LoginView.cleanServer("http://atlas.tail8d54ec.ts.net"))
        XCTAssertNil(LoginView.cleanServer("ftp://x"))
    }

    @MainActor
    func testLogoutClearsSessionCookieEvenOffline() async {
        let server = "https://127.0.0.1:9"   // nothing listens: the logout request fails
        let prev = APIClient.shared.serverURL
        defer { APIClient.shared.serverURL = prev }
        APIClient.shared.serverURL = server
        let cookie = HTTPCookie(properties: [.name: "fh_session", .value: "x", .domain: "127.0.0.1", .path: "/"])!
        HTTPCookieStorage.shared.setCookie(cookie)
        await AppSession().logout()
        XCTAssertTrue(HTTPCookieStorage.shared.cookies(for: URL(string: server)!)?.isEmpty ?? true)
    }
}
