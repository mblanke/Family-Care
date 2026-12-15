import XCTest
@testable import FamilyHub

/// Parent mode's Today (pills, check-in, call): the pure choices behind it.
final class ParentModeTests: XCTestCase {
    private func contact(_ id: Int, _ name: String, role: String, emergency: Bool = false) -> Contact {
        Contact(id: id, name: name, role: role, phone: "555-01\(id)", address: nil, notes: nil,
                personId: nil, isEmergency: emergency)
    }

    private func appt(_ title: String, _ start: String) -> Occurrence {
        try! JSONDecoder.snake.decode(Occurrence.self, from: Data("""
        {"appointment_id": 1, "title": "\(title)", "start": "\(start)", "for_both": false, "needs_ride": false}
        """.utf8))
    }

    func testCallSplitsFamilyFromEmergency() {
        let list = [contact(1, "Ambulance", role: "paramedics", emergency: true),
                    contact(2, "Marc", role: "family"),
                    contact(3, "Dr. Lee", role: "doctor"),
                    contact(4, "Sam", role: "family", emergency: true)]
        XCTAssertEqual(ParentTodayView.family(list).map(\.name), ["Marc", "Sam"])
        // A family member marked emergency is shown once, as family.
        XCTAssertEqual(ParentTodayView.emergency(list).map(\.name), ["Ambulance"])
    }

    func testNextAppointmentSkipsPastOnes() {
        var c = DateComponents(); c.year = 2026; c.month = 12; c.day = 14; c.hour = 13; c.minute = 0
        let now = Calendar.current.date(from: c)!
        let list = [appt("Later", "2026-12-14T16:00:00"), appt("Gone", "2026-12-14T09:00:00"),
                    appt("Soon", "2026-12-14T14:30:00")]
        XCTAssertEqual(ParentTodayView.nextAppointment(list, now: now)?.title, "Soon")
        XCTAssertNil(ParentTodayView.nextAppointment([appt("Gone", "2026-12-14T09:00:00")], now: now))
    }

    func testGreeting() {
        var c = DateComponents(); c.year = 2026; c.month = 12; c.day = 14
        c.hour = 8; XCTAssertEqual(ParentTodayView.greeting(for: Calendar.current.date(from: c)!), "Good morning")
        c.hour = 15; XCTAssertEqual(ParentTodayView.greeting(for: Calendar.current.date(from: c)!), "Good afternoon")
        c.hour = 20; XCTAssertEqual(ParentTodayView.greeting(for: Calendar.current.date(from: c)!), "Good evening")
    }

    func testTodayDecodesCheckinAndOlderServers() throws {
        let base = #""appointments":[],"rides_today":[],"open_todos":[],"upcoming_birthdays":[]"#
        let now = try JSONDecoder.snake.decode(TodayData.self, from: Data("{\(base),\"checked_in_today\":true}".utf8))
        XCTAssertEqual(now.checkedInToday, true)
        let old = try JSONDecoder.snake.decode(TodayData.self, from: Data("{\(base)}".utf8))
        XCTAssertNil(old.checkedInToday)
    }

    func testFamilyIsAContactRole() {
        XCTAssertEqual(ContactRole.meta("family").label, "Family")
    }
}

private extension JSONDecoder {
    static var snake: JSONDecoder { let d = JSONDecoder(); d.keyDecodingStrategy = .convertFromSnakeCase; return d }
}

/// One date of a repeating appointment (2026-12-15).
final class AppointmentOccurrenceTests: XCTestCase {
    func testOccurrencePathUsesTheOccurrenceDate() {
        XCTAssertEqual(AppointmentRules.occurrencePath(appointmentId: 7, start: "2027-01-15T14:00:00"),
                       "/api/appointments/7/occurrences/2027-01-15")
    }

    func testJustThisDateUsesTheEditedDayNotTheSeriesStart() {
        let series = Date(timeIntervalSince1970: 0), edited = Date(timeIntervalSince1970: 86_400 * 40)
        XCTAssertEqual(AppointmentRules.anchorDay(seriesStart: series, keepsRepeating: false, edited: edited), edited)
        XCTAssertEqual(AppointmentRules.anchorDay(seriesStart: series, keepsRepeating: true, edited: edited), series)
    }
}
