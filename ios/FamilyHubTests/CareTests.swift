import XCTest
@testable import FamilyHub

final class CareTests: XCTestCase {
    private var decoder: JSONDecoder {
        let d = JSONDecoder()
        d.keyDecodingStrategy = .convertFromSnakeCase
        return d
    }

    private let toronto = TimeZone(identifier: "America/Toronto")!

    private func note(_ id: Int, _ kind: String?, resolved: Bool = false, staff: String? = nil,
                      occurred: String? = nil) -> CareNote {
        CareNote(id: id, personId: 1, authorUserId: 1, authorName: "Marc", body: "Body \(id)",
                 createdAt: "2026-11-09T19:05:00", kind: kind, staffName: staff, occurredAt: occurred,
                 resolvedAt: resolved ? "2026-11-09T20:00:00" : nil)
    }

    // MARK: decoding

    func testCareNoteDecodesNewFields() throws {
        let json = """
        {"id":3,"person_id":1,"author_user_id":2,"author_name":"Marc","body":"Hip X-ray clear",
         "created_at":"2026-11-09T19:05:00","kind":"update","staff_name":"Dr. Roy",
         "occurred_at":"2026-11-09T14:00:00","resolved_at":null}
        """.data(using: .utf8)!
        let n = try decoder.decode(CareNote.self, from: json)
        XCTAssertEqual(n.noteKind, .update)
        XCTAssertEqual(n.staffName, "Dr. Roy")
        XCTAssertFalse(n.isResolved)
    }

    func testCareNoteFromOlderServerIsPlainNote() throws {
        let json = """
        {"id":1,"person_id":1,"author_user_id":2,"author_name":"Mom","body":"hi","created_at":"2026-07-01T10:00:00"}
        """.data(using: .utf8)!
        XCTAssertEqual(try decoder.decode(CareNote.self, from: json).noteKind, .note)
    }

    func testUnknownKindFallsBackToNote() {
        XCTAssertEqual(note(1, "something_new").noteKind, .note)
    }

    func testPersonDecodesWithAndWithoutProfile() throws {
        let old = ##"{"id":1,"name":"Dad","slug":"dad","color":"#1f6feb"}"##.data(using: .utf8)!
        XCTAssertNil(try decoder.decode(Person.self, from: old).allergies)
        let new = ##"{"id":1,"name":"Dad","slug":"dad","color":"#1f6feb","date_of_birth":"1940-02-03","allergies":"Penicillin","conditions":null,"mobility_notes":"Walker"}"##.data(using: .utf8)!
        let p = try decoder.decode(Person.self, from: new)
        XCTAssertEqual(p.allergies, "Penicillin")
        XCTAssertEqual(p.mobilityNotes, "Walker")
    }

    func testSummaryDecodes() throws {
        let json = """
        {"generated_at":"2026-11-09T15:00:00",
         "person":{"id":1,"name":"Dad","slug":"dad","color":"#1f6feb","allergies":"Penicillin"},
         "current_stay":{"id":4,"person_id":1,"hospital":"General","ward":"4 West","room":"12",
                         "ward_phone":"613-555-0100","reason":null,"admitted_on":"2026-11-08","discharged_on":null},
         "medications":[{"id":1,"name":"Amlodipine","dose":"5 mg","slot":"morning","times":{"morning":1.0},
                         "purpose":null,"prescriber":"Dr. Lee","prn":false,"active":true,"pack_pickup":null}],
         "medication_changes":[],"bp_readings":[],"bp_target":null,"falls":[],"open_questions":[],"contacts":[]}
        """.data(using: .utf8)!
        let s = try decoder.decode(Summary.self, from: json)
        XCTAssertEqual(s.currentStay?.whereLine, "General · 4 West · Room 12")
        XCTAssertTrue(s.currentStay?.isCurrent ?? false)
        XCTAssertEqual(s.medications.first?.prescriber, "Dr. Lee")
    }

    // MARK: care log helpers

    func testWhereLineSkipsMissingParts() {
        let s = Stay(id: 1, personId: 1, hospital: "General", ward: nil, room: "", wardPhone: nil,
                     reason: nil, admittedOn: "2026-11-08", dischargedOn: "2026-11-10")
        XCTAssertEqual(s.whereLine, "General · Room ")
        XCTAssertFalse(s.isCurrent)
    }

    func testFilterAndChipCounts() {
        let notes = [note(1, "question"), note(2, "question", resolved: true), note(3, "fall"), note(4, "update")]
        XCTAssertEqual(CareLog.filtered(notes, by: nil).count, 4)
        XCTAssertEqual(CareLog.filtered(notes, by: .question).map(\.id), [2, 1])   // same time: newest id first
        XCTAssertEqual(CareLog.chipTitle(.question, in: notes), "Questions (1)")
        XCTAssertEqual(CareLog.chipTitle(.discharge, in: notes), "Discharge")
        XCTAssertEqual(CareLog.chipTitle(.fall, in: notes), "Falls")
    }

    func testLogIsOrderedByWhenItHappened() {
        // Logged later (higher id) but happened earlier: must sort below.
        let earlierFall = note(9, "fall", occurred: "2026-11-08T06:30:00")
        let update = note(3, "update", occurred: "2026-11-09T14:00:00")
        let stampOnly = note(5, "note")   // created 19:05 UTC = 14:05 Toronto
        XCTAssertEqual(CareLog.filtered([earlierFall, update, stampOnly], by: nil, timeZone: toronto).map(\.id), [5, 3, 9])
    }

    func testBylinePrefersEnteredTimeAndConvertsServerStamp() {
        // Entered wall-clock time is shown verbatim.
        XCTAssertEqual(CareLog.byline(note(1, "update", staff: "Dr. Roy", occurred: "2026-11-09T14:00:00"), timeZone: toronto),
                       "November 9, 2:00 pm · Dr. Roy · logged by Marc")
        // No entered time: the UTC stamp 19:05 is 2:05 pm in Toronto (EST, UTC-5).
        XCTAssertEqual(CareLog.byline(note(2, "note"), timeZone: toronto), "November 9, 2:05 pm · logged by Marc")
    }

    // MARK: formatting

    func testUtcToLocalCrossesMidnightAndDST() {
        XCTAssertEqual(Format.utcToLocal("2026-11-10T02:30:00", timeZone: toronto), "2026-11-09T21:30:00")
        XCTAssertEqual(Format.utcToLocal("2026-07-16T02:30:00", timeZone: toronto), "2026-07-15T22:30:00")
        XCTAssertEqual(Format.utcToLocal("2026-11-10T02:30:00.123456", timeZone: toronto), "2026-11-09T21:30:00")
        XCTAssertEqual(Format.utcToLocal("garbage", timeZone: toronto), "garbage")
    }

    func testDayNumberCountsAdmissionAsDayOne() {
        let today = Format.date(fromDay: "2026-11-09")!
        XCTAssertEqual(Format.dayNumber(since: "2026-11-09", today: today), 1)
        XCTAssertEqual(Format.dayNumber(since: "2026-11-07", today: today), 3)
        XCTAssertEqual(Format.dayNumber(since: "2026-11-12", today: today), 1)   // future date never goes below 1
        XCTAssertNil(Format.dayNumber(since: "nope", today: today))
    }

    func testBirthDateShowsAgeBeforeAndAfterBirthday() {
        XCTAssertEqual(Format.birthDate("1940-02-03", today: Format.date(fromDay: "2026-11-09")!), "February 3, 1940 (age 86)")
        XCTAssertEqual(Format.birthDate("1940-12-25", today: Format.date(fromDay: "2026-11-09")!), "December 25, 1940 (age 85)")
    }

    func testFileSafeNames() {
        XCTAssertEqual(Format.fileSafe("Jean-Guy O'Neil"), "Jean-Guy-O-Neil")
        XCTAssertEqual(Format.fileSafe("../../etc"), "etc")
        XCTAssertEqual(Format.fileSafe("///"), "person")
    }

    func testDialableKeepsDigitsAndPlus() {
        XCTAssertEqual(Format.dialable("+1 (613) 555-0100 ext"), "+16135550100")
    }

    func testSummaryText() {
        let med = Med(id: 1, name: "A", dose: "5 mg", slot: "bedtime", purpose: "blood pressure",
                      prescriber: "Dr. Lee", prn: true, active: true, packPickup: nil)
        XCTAssertEqual(SummaryText.medDetail(med), "Bedtime · blood pressure · Dr. Lee · as needed")
        let bare = Med(id: 2, name: "B", dose: "1", slot: "morning", purpose: nil, prescriber: "", prn: false,
                       active: true, packPickup: nil)
        XCTAssertEqual(SummaryText.medDetail(bare), "Morning")
        let r = Reading(id: 1, systolic: 132, diastolic: 84, pulse: 70, takenAt: "2026-11-09T13:05:00", note: nil, status: nil)
        XCTAssertEqual(SummaryText.reading(r, timeZone: toronto), "November 9, 8:05 am: 132/84, pulse 70")
        let noPulse = Reading(id: 2, systolic: 120, diastolic: 80, pulse: nil, takenAt: "2026-11-09T13:05:00", note: nil, status: nil)
        XCTAssertEqual(SummaryText.reading(noPulse, timeZone: toronto), "November 9, 8:05 am: 120/80")
    }

    // MARK: navigation

    func testFiveTabsPerRoleAndMoreMenu() {
        for role in [Role.admin, .family, .parent] {
            XCTAssertEqual(Screen.tabs(for: role).count, 5, "\(role)")
        }
        XCTAssertEqual(Screen.tabs(for: .admin), [.today, .care, .medications, .lists, .more])
        XCTAssertFalse(Screen.tabs(for: .parent).contains(.care))
        XCTAssertTrue(Screen.moreItems(for: .parent).isEmpty)
        XCTAssertTrue(Screen.moreItems(for: .admin).contains(.accounts))
        XCTAssertFalse(Screen.moreItems(for: .family).contains(.accounts))
        XCTAssertFalse(Screen.sidebar(for: .admin).contains(.more))
        // Every destination is reachable for an admin.
        XCTAssertEqual(Set(Screen.sidebar(for: .admin)), Set(Screen.allCases).subtracting([.more]))
    }

    @MainActor
    func testNavigatorRoutesIntoMoreOnPhoneAndDirectOnPad() {
        let nav = Navigator()
        nav.isCompact = true
        nav.go(.bp, role: .admin)
        XCTAssertEqual(nav.selection, .more)
        XCTAssertEqual(nav.morePath, [.bp])
        nav.go(.care, role: .admin)
        XCTAssertEqual(nav.selection, .care)
        XCTAssertTrue(nav.morePath.isEmpty)
        nav.go(.bp, role: .parent)          // a tab for parents
        XCTAssertEqual(nav.selection, .bp)
        nav.go(.accounts, role: .parent)    // not available: stays put
        XCTAssertEqual(nav.selection, .bp)
        nav.isCompact = false
        nav.go(.summary, role: .family)
        XCTAssertEqual(nav.selection, .summary)
    }

    func testNudgeDestinations() {
        XCTAssertEqual(TodayView.destination(for: "meds_due"), .medications)
        XCTAssertEqual(TodayView.destination(for: "questions_open"), .care)
        XCTAssertEqual(TodayView.destination(for: "bp_stale"), .bp)
        XCTAssertNil(TodayView.destination(for: "bill_due"))
        XCTAssertNil(TodayView.destination(for: "future_kind"))
    }

    func testPersonPickKeepsCurrentThenRememberedThenFirst() {
        let dad = Person(id: 1, name: "Dad", slug: "dad", color: "#1f6feb")
        let mom = Person(id: 2, name: "Mom", slug: "mom", color: "#a371f7")
        XCTAssertEqual(PeopleStore.pick(from: [dad, mom], current: 2, remembered: 1)?.id, 2)
        XCTAssertEqual(PeopleStore.pick(from: [dad, mom], current: nil, remembered: 2)?.id, 2)
        XCTAssertEqual(PeopleStore.pick(from: [dad, mom], current: 9, remembered: 0)?.id, 1)
        XCTAssertNil(PeopleStore.pick(from: [], current: 1, remembered: 1))
    }
}
