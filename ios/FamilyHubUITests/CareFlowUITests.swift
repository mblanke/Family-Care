import XCTest

/// End-to-end care-log flow. Runs only against a throwaway local server, never the live one:
///   TEST_RUNNER_FH_TEST_SERVER=http://localhost:8099 \
///   TEST_RUNNER_FH_AUTO_USER=… TEST_RUNNER_FH_AUTO_PASS=… xcodebuild test …
/// Expects the seed people and one open hospital stay for the first person.
final class CareFlowUITests: XCTestCase {
    private func launch(tab: String) throws -> XCUIApplication {
        let env = ProcessInfo.processInfo.environment
        guard let server = env["FH_TEST_SERVER"], let user = env["FH_AUTO_USER"], let pass = env["FH_AUTO_PASS"] else {
            throw XCTSkip("Set TEST_RUNNER_FH_TEST_SERVER / _FH_AUTO_USER / _FH_AUTO_PASS to run the care flow")
        }
        let app = XCUIApplication()
        app.launchArguments = ["-fh.serverURL", server]
        app.launchEnvironment = ["FH_AUTO_USER": user, "FH_AUTO_PASS": pass, "FH_AUTO_TAB": tab]
        app.launch()
        return app
    }

    func testLogUpdateThenAskAndAnswerQuestion() throws {
        let app = try launch(tab: "care")
        let add = app.buttons["Add to care log"]
        if !add.waitForExistence(timeout: 15) {
            app.tabBars.buttons["Care"].tap()
            XCTAssertTrue(add.waitForExistence(timeout: 10), "Care screen did not appear")
        }

        // Log an update from staff.
        let stamp = Int(Date().timeIntervalSince1970) % 100000
        let update = "UI test update \(stamp)"
        add.tap()
        let field = app.textFields["What did they say?"].firstMatch
        let editor = field.exists ? field : app.textViews.firstMatch
        XCTAssertTrue(editor.waitForExistence(timeout: 5), "Note field did not appear")
        editor.tap()
        editor.typeText(update)
        app.buttons["Save"].tap()
        XCTAssertTrue(app.staticTexts["Update logged"].waitForExistence(timeout: 10), "No confirmation after saving an update")
        XCTAssertTrue(app.staticTexts[update].waitForExistence(timeout: 10), "Saved update not in the log")

        // Ask a question, then check it off.
        let question = "UI test question \(stamp)"
        add.tap()
        app.buttons["Question"].firstMatch.tap()
        let qField = app.textFields["What do you want to ask?"].firstMatch
        let qEditor = qField.waitForExistence(timeout: 5) ? qField : app.textViews.firstMatch
        qEditor.tap()
        qEditor.typeText(question)
        app.buttons["Save"].tap()
        XCTAssertTrue(app.staticTexts[question].waitForExistence(timeout: 10), "Saved question not in the log")
        let check = app.buttons["Check off: \(question)"]
        XCTAssertTrue(check.waitForExistence(timeout: 5))
        check.tap()
        XCTAssertTrue(app.buttons["Mark as not done: \(question)"].waitForExistence(timeout: 10), "Question did not show as answered")
    }

    func testTodayShowsHospitalCardAndQuickAddOpensComposer() throws {
        let app = try launch(tab: "today")
        XCTAssertTrue(app.buttons["Open care log"].waitForExistence(timeout: 15), "Hospital card missing on Today")
        app.buttons["Fall"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Save"].waitForExistence(timeout: 10), "Quick add did not open the care-log form")
        XCTAssertTrue(app.staticTexts["When it happened"].waitForExistence(timeout: 5)
                      || app.datePickers.firstMatch.waitForExistence(timeout: 5), "Fall form has no time field")
        app.buttons["Cancel"].tap()
    }

    func testSummaryReachableFromMore() throws {
        let app = try launch(tab: "more")
        let row = app.buttons["Summary for staff"].firstMatch
        XCTAssertTrue(row.waitForExistence(timeout: 15))
        row.tap()
        XCTAssertTrue(app.staticTexts["About"].waitForExistence(timeout: 10), "Summary did not load")
        XCTAssertTrue(app.staticTexts["Current hospital stay"].exists)
    }
}
