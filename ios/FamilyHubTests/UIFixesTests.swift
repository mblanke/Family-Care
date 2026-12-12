import XCTest
import SwiftUI
@testable import FamilyHub

/// Pure logic added with the 2026-12-12 UI/UX fixes.
final class UIFixesTests: XCTestCase {
    private let dad = Person(id: 1, name: "Dad", slug: "dad", color: "#1f6feb")
    private let mom = Person(id: 2, name: "Mom", slug: "mom", color: "#a371f7")

    // MARK: Errors in plain words

    func testErrorCopyIsPlain() {
        XCTAssertEqual(ErrorCopy.message(for: URLError(.notConnectedToInternet)),
                       "Can't reach the family server. Check the connection and try again.")
        XCTAssertEqual(ErrorCopy.message(for: APIError.http(status: 401, detail: "x")), "Please sign in again.")
        XCTAssertEqual(ErrorCopy.message(for: APIError.http(status: 403, detail: "x")), "This account isn't allowed to do that.")
        XCTAssertTrue(ErrorCopy.message(for: APIError.http(status: 404, detail: "x")).contains("isn't there"))
        XCTAssertTrue(ErrorCopy.message(for: APIError.http(status: 503, detail: "x")).contains("had a problem"))
        // Raw server text never leaks through.
        XCTAssertFalse(ErrorCopy.message(for: APIError.http(status: 422, detail: "value_error.missing")).contains("value_error"))
    }

    // MARK: BP entry

    func testBpSaveNeedsBothNumbersPulseOptional() {
        XCTAssertFalse(BpEntry.canSave(systolic: nil, diastolic: nil))
        XCTAssertFalse(BpEntry.canSave(systolic: 142, diastolic: nil))
        XCTAssertTrue(BpEntry.canSave(systolic: 142, diastolic: 88))
    }

    func testParentsDeleteOnlyTheirOwnReadings() {
        func reading(by user: Int?) -> Reading {
            Reading(id: 1, systolic: 140, diastolic: 90, pulse: nil, takenAt: "2026-12-12T09:00:00",
                    note: nil, status: nil, recordedBy: user)
        }
        XCTAssertTrue(BpEntry.canDelete(reading(by: 5), role: .parent, userId: 5))
        XCTAssertFalse(BpEntry.canDelete(reading(by: 6), role: .parent, userId: 5))
        XCTAssertFalse(BpEntry.canDelete(reading(by: nil), role: .parent, userId: 5))
        XCTAssertTrue(BpEntry.canDelete(reading(by: 6), role: .family, userId: 5))
    }

    func testMonthlyEditKeepsSeriesAnchor() {
        let first = Date(timeIntervalSince1970: 0), opened = Date(timeIntervalSince1970: 86_400 * 60)
        XCTAssertEqual(AppointmentRules.anchorDay(seriesStart: first, keepsRepeating: true, edited: opened), first)
        XCTAssertEqual(AppointmentRules.anchorDay(seriesStart: first, keepsRepeating: false, edited: opened), opened)
        XCTAssertEqual(AppointmentRules.anchorDay(seriesStart: nil, keepsRepeating: true, edited: opened), opened)
    }

    @MainActor
    func testTypedNumberMustBeWholeAndInRange() {
        XCTAssertEqual(BigStepper.parse(" 142 ", in: 60...260), 142)
        XCTAssertNil(BigStepper.parse("14.2", in: 60...260))
        XCTAssertNil(BigStepper.parse("30", in: 60...260))
        XCTAssertNil(BigStepper.parse("", in: 60...260))
    }

    // MARK: Person default

    func testParentDefaultsToOwnRecordUnlessAlreadyChosen() {
        XCTAssertEqual(PeopleStore.pick(from: [dad, mom], current: nil, remembered: 1, own: 2)?.id, 2)
        XCTAssertEqual(PeopleStore.pick(from: [dad, mom], current: 1, remembered: 1, own: 2)?.id, 1)
        XCTAssertEqual(PeopleStore.pick(from: [dad, mom], current: nil, remembered: 1, own: 9)?.id, 1)
    }

    @MainActor
    func testSaveTargetSaysYouForOwnRecord() {
        let store = PeopleStore()
        store.ownPersonId = 2
        XCTAssertEqual(store.saveTarget(mom), "you")
        XCTAssertEqual(store.saveTarget(dad), "Dad")
    }

    // MARK: Text size

    func testParentsGetStandardOrLargeOnly() {
        XCTAssertEqual(FHScale.choices(for: .parent), [.normal, .large])
        XCTAssertEqual(FHScale.choices(for: .admin), [.compact, .normal, .large])
        XCTAssertEqual(FHScale.effective(stored: "compact", role: .parent, dynamicType: .large), .normal)
        XCTAssertEqual(FHScale.effective(stored: "compact", role: .family, dynamicType: .large), .compact)
    }

    func testAccessibilitySizesKeepGrowingPastLarge() {
        XCTAssertEqual(FHScale.accessibilityBoost(.xxxLarge), 1)
        XCTAssertEqual(FHScale.accessibilityBoost(.accessibility1), 1.1)
        XCTAssertEqual(FHScale.accessibilityBoost(.accessibility5), 1.5)
    }

    // MARK: Navigation

    func testNudgesOnlyLeadWhereTheRoleCanGo() {
        XCTAssertEqual(TodayView.destination(for: "meds_due", role: .parent), .medications)
        XCTAssertEqual(TodayView.destination(for: "bp_stale", role: .parent), .bp)
        XCTAssertNil(TodayView.destination(for: "ride_tomorrow", role: .parent))
        XCTAssertNil(TodayView.destination(for: "questions_open", role: .parent))
        XCTAssertEqual(TodayView.destination(for: "ride_tomorrow", role: .family), .schedule)
    }

    @MainActor
    func testNavigatorRefusesUnreachableScreenOnPad() {
        let nav = Navigator()
        nav.isCompact = false
        nav.go(.schedule, role: .parent)
        XCTAssertEqual(nav.selection, .today)
    }

    func testSidebarGroups() {
        let sections = Screen.sections(of: Screen.sidebar(for: .admin))
        XCTAssertEqual(sections.map(\.title), ["Care", "Plans", "People", "Admin"])
        XCTAssertEqual(Set(sections.flatMap(\.screens)), Set(Screen.sidebar(for: .admin)))
        XCTAssertFalse(Screen.sections(of: Screen.sidebar(for: .family)).map(\.title).contains("Admin"))
    }

    // MARK: Forms

    func testAppointmentNeedsAPersonUnlessForEveryone() {
        XCTAssertFalse(AppointmentRules.canSave(title: "Clinic", forBoth: false, personId: nil))
        XCTAssertTrue(AppointmentRules.canSave(title: "Clinic", forBoth: false, personId: 1))
        XCTAssertTrue(AppointmentRules.canSave(title: "Clinic", forBoth: true, personId: nil))
        XCTAssertFalse(AppointmentRules.canSave(title: "  ", forBoth: true, personId: nil))
    }

    func testBirthdayDayAndYearRules() {
        XCTAssertEqual(BirthdayRules.maxDay(month: 2), 29)
        XCTAssertEqual(BirthdayRules.maxDay(month: 4), 30)
        XCTAssertEqual(BirthdayRules.maxDay(month: 12), 31)
        XCTAssertTrue(BirthdayRules.isValidYear(""))
        XCTAssertTrue(BirthdayRules.isValidYear("1946"))
        XCTAssertFalse(BirthdayRules.isValidYear("46"))
        XCTAssertFalse(BirthdayRules.isValidYear("19x6"))
        XCTAssertFalse(BirthdayRules.isValidYear("3000"))
    }

    func testOccurrenceDecodesWithAndWithoutRecurrence() throws {
        let d = JSONDecoder()
        d.keyDecodingStrategy = .convertFromSnakeCase
        let old = #"{"appointment_id":1,"title":"A","start":"2026-12-12T10:00:00","for_both":true,"needs_ride":false}"#
        XCTAssertFalse(try d.decode(Occurrence.self, from: Data(old.utf8)).repeatsMonthly)
        let monthly = #"{"appointment_id":1,"title":"A","start":"2026-12-12T10:00:00","for_both":true,"needs_ride":false,"recurrence":"monthly","recur_day":12,"series_start":"2026-01-12T10:00:00"}"#
        let occ = try d.decode(Occurrence.self, from: Data(monthly.utf8))
        XCTAssertTrue(occ.repeatsMonthly)
        XCTAssertEqual(occ.seriesStart, "2026-01-12T10:00:00")
        XCTAssertEqual(occ.recurDay, 12)
    }

    // MARK: Layout and pillbox

    func testFlowLayoutWraps() {
        let sizes = [CGSize(width: 60, height: 20), CGSize(width: 60, height: 20), CGSize(width: 60, height: 30)]
        let result = FlowLayout.positions(sizes: sizes, width: 130, spacing: 8)
        XCTAssertEqual(result.points, [CGPoint(x: 0, y: 0), CGPoint(x: 68, y: 0), CGPoint(x: 0, y: 28)])
        XCTAssertEqual(result.height, 58)
    }

    @MainActor
    func testWeekdayHeaderFollowsFirstWeekday() {
        var calendar = Calendar(identifier: .gregorian)
        calendar.locale = Locale(identifier: "en_CA")
        calendar.firstWeekday = 2
        XCTAssertEqual(MonthView.weekdayLabels(calendar).first, "Mon")
        XCTAssertEqual(MonthView.weekdayLabels(calendar).last, "Sun")
    }

    @MainActor
    func testNextPackPickupIsEarliestActive() {
        func med(_ id: Int, _ pickup: String?, active: Bool = true) -> Med {
            Med(id: id, name: "M\(id)", dose: "5 mg", slot: "morning", prn: false, active: active, packPickup: pickup)
        }
        XCTAssertEqual(PillboxCard.nextPickup([med(1, "2026-12-20"), med(2, "2026-12-14"), med(3, "2026-12-01", active: false)]),
                       "2026-12-14")
        XCTAssertNil(PillboxCard.nextPickup([med(1, nil)]))
    }

    func testDraftsRoundTripAndClearOnSignOut() {
        let key = Drafts.key("test", user: 7, record: 3)
        Drafts.save(["a": "b"], key: key)
        XCTAssertEqual(Drafts.load([String: String].self, key: key), ["a": "b"])
        Drafts.clearAll()
        XCTAssertNil(Drafts.load([String: String].self, key: key))
    }
}
