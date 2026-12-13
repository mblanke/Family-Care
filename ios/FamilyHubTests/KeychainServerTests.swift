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
