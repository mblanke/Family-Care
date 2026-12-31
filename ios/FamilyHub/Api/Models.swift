import Foundation

// DTOs mirror frontend/src/api/types.ts and backend/app/schemas/*.
// All datetimes stay as verbatim strings — the server sends naive ISO and the
// web client renders without re-zoning (frontend/src/lib/format.ts). We do the same.

enum Role: String, Codable {
    case admin, family, parent
}

struct User: Codable, Identifiable {
    var id: Int
    var username: String
    var displayName: String
    var role: Role
    var fontScale: String
    var personId: Int?
}

struct MeOut: Codable {
    var user: User
    var appDisplayName: String
}

struct LoginOut: Codable {
    var user: User
}

struct Person: Codable, Identifiable, Hashable {
    var id: Int
    var name: String
    var slug: String
    var color: String
    // Profile for the staff summary. Free text, shown verbatim.
    var dateOfBirth: String?
    var allergies: String?
    var conditions: String?
    var mobilityNotes: String?
}

struct ProfileIn: Codable {
    var dateOfBirth: String?
    var allergies: String?
    var conditions: String?
    var mobilityNotes: String?
}

// MARK: - Care log (notes with a kind), hospital stays, staff summary, care feed

enum NoteKind: String, CaseIterable, Identifiable {
    case update, question, fall, discharge, note
    var id: String { rawValue }

    /// Kinds offered when logging from the Care tab, in the order they are used at a bedside.
    static let loggable: [NoteKind] = [.update, .question, .fall, .discharge]

    var label: String {
        switch self {
        case .update: return "Update"
        case .question: return "Question"
        case .fall: return "Fall"
        case .discharge: return "Discharge"
        case .note: return "Note"
        }
    }

    var plural: String {
        switch self {
        case .update: return "Updates"
        case .question: return "Questions"
        case .fall: return "Falls"
        case .discharge: return "Discharge"
        case .note: return "Notes"
        }
    }

    var icon: String {
        switch self {
        case .update: return "text.bubble.fill"
        case .question: return "questionmark.circle.fill"
        case .fall: return "figure.fall"
        case .discharge: return "house.fill"
        case .note: return "note.text"
        }
    }

    var canResolve: Bool { self == .question || self == .discharge }
}

struct CareNote: Codable, Identifiable, Hashable {
    var id: Int
    var personId: Int
    var authorUserId: Int
    var authorName: String
    var body: String
    var createdAt: String       // naive UTC (server stamp)
    var kind: String?           // absent on servers older than the care log
    var staffName: String?
    var occurredAt: String?     // local wall-clock, as entered
    var resolvedAt: String?

    var noteKind: NoteKind { NoteKind(rawValue: kind ?? "note") ?? .note }
    var isResolved: Bool { resolvedAt != nil }
}

struct CareNoteIn: Codable {
    var body: String
    var kind: String
    var staffName: String?
    var occurredAt: String?
}

struct ResolveIn: Codable { var resolved: Bool }

struct Stay: Codable, Identifiable, Hashable {
    var id: Int
    var personId: Int
    var hospital: String
    var ward: String?
    var room: String?
    var wardPhone: String?
    var reason: String?
    var admittedOn: String
    var dischargedOn: String?

    var isCurrent: Bool { dischargedOn == nil }

    /// "General · 4 West · Room 12"
    var whereLine: String {
        [hospital, ward, room.map { "Room \($0)" }].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }
}

struct StayIn: Codable {
    var hospital: String
    var ward: String?
    var room: String?
    var wardPhone: String?
    var reason: String?
    var admittedOn: String
    var dischargedOn: String?
}

struct Summary: Codable {
    var generatedAt: String
    var person: Person
    var currentStay: Stay?
    var medications: [Med]
    var medicationChanges: [MedChange]
    var bpReadings: [Reading]
    var bpTarget: BpTarget?
    var falls: [CareNote]
    var openQuestions: [CareNote]
    var contacts: [Contact]
}

struct Nudge: Codable, Identifiable, Hashable {
    var key: String
    var kind: String
    var title: String
    var body: String
    var priority: Int
    var personId: Int?
    var id: String { key }
}

struct CareFeed: Codable {
    var nudges: [Nudge]
}

struct Occurrence: Codable, Identifiable, Hashable {
    var appointmentId: Int
    var title: String
    var start: String
    var end: String?
    var location: String?
    var personId: Int?
    var forBoth: Bool
    var needsRide: Bool
    var notes: String?
    /// "none" | "monthly". Optional so servers older than the field still decode.
    var recurrence: String?
    var recurDay: Int?
    /// The series' first start (naive ISO), so editing a monthly series keeps its anchor.
    var seriesStart: String?
    /// Who said "I'll drive"; nil while the ride still needs someone.
    var driverName: String?

    var repeatsMonthly: Bool { recurrence == "monthly" }

    // Recurring appointments expand into several occurrences with the same
    // appointment_id, so identity needs the start too.
    var id: String { "\(appointmentId)-\(start)" }
}

struct TodayData: Codable {
    var appointments: [Occurrence]
    var ridesToday: [Occurrence]
    var openTodos: [Todo]
    var upcomingBirthdays: [Upcoming]
    /// The parents' "we're doing fine" tap today; nil from an older server.
    var checkedInToday: Bool? = nil
}

struct WeekDay: Codable, Identifiable {
    var date: String
    var appointments: [Occurrence]
    var id: String { date }
}

struct WeekData: Codable {
    var weekStart: String
    var days: [WeekDay]
    var driverRuns: [Occurrence]
}

struct AppointmentIn: Codable {
    var title: String
    var start: String
    var end: String?
    var location: String?
    var personId: Int?
    var forBoth: Bool = false
    var needsRide: Bool = false
    var notes: String?
    var recurrence: String = "none"
    var recurDay: Int?
}

struct Todo: Codable, Identifiable {
    var id: Int
    var text: String
    var done: Bool
    var assigneeId: Int?
    var doneAt: String?
}

struct GroceryItem: Codable, Identifiable {
    var id: Int
    var name: String
    var store: String   // costco | grocery | either — distinct from the filter's "all"
    var qty: Int
    var checked: Bool
}

struct Birthday: Codable, Identifiable {
    var id: Int
    var name: String
    var month: Int
    var day: Int
    var year: Int?
}

struct Upcoming: Codable, Identifiable {
    var birthdayId: Int
    var name: String
    var nextDate: String
    var daysUntil: Int
    var turning: Int?
    var id: Int { birthdayId }
}

struct Med: Codable, Identifiable {
    var id: Int
    var name: String
    var dose: String    // free text, never interpreted
    var slot: String    // morning | noon | evening | bedtime
    var purpose: String?
    var prescriber: String?
    var prn: Bool
    var active: Bool
    var packPickup: String?
}

/// One day of the pillbox (GET/POST/DELETE /api/people/{id}/med-admin).
struct MedDay: Codable {
    struct Slot: Codable, Hashable {
        var slot: String    // morning | noon | evening | bedtime
        var due: Bool
        var taken: Bool
    }
    var on: String
    var slots: [Slot]
}

struct MedChange: Codable, Identifiable {
    var id: Int
    var changeType: String  // added | stopped | dose_changed | note
    var summary: String
    var reason: String?
    var recordedAt: String
    var medicationId: Int?
}

struct Regimen: Codable {
    var regimen: [Med]
    var history: [MedChange]
}

struct MedIn: Codable {
    var name: String
    var dose: String
    var slot: String = "morning"
    var purpose: String?
    var prescriber: String?
    var prn: Bool = false
    var reason: String?
    var scanId: String?
    var keepPhoto: Bool = false
}

struct ReadingStatus: Codable, Hashable {
    var systolic: String  // within | above | below
    var diastolic: String
}

struct Reading: Codable, Identifiable {
    var id: Int
    var systolic: Int
    var diastolic: Int
    var pulse: Int?
    var takenAt: String
    var note: String?
    var status: ReadingStatus?
    var recordedBy: Int?        // user id; absent on older servers
}

struct BpTarget: Codable {
    var sysLow: Int
    var sysHigh: Int
    var diaLow: Int
    var diaHigh: Int
    var doctorLabel: String
}

struct BpView: Codable {
    var readings: [Reading]
    var target: BpTarget?
}

struct BpIn: Codable {
    var systolic: Int
    var diastolic: Int
    var pulse: Int?
    var takenAt: String?
    var note: String?
}

struct Contact: Codable, Identifiable {
    var id: Int
    var name: String
    var role: String    // see ContactRole
    var phone: String
    var address: String?
    var notes: String?
    var personId: Int?
    var isEmergency: Bool
}

struct ContactIn: Codable {
    var name: String
    var role: String
    var phone: String
    var address: String?
    var notes: String?
    var personId: Int?
    var isEmergency: Bool = false
}

struct Account: Codable, Identifiable {
    var id: Int
    var username: String
    var displayName: String
    var role: Role
    var personId: Int?
    var isActive: Bool
}

struct AccountIn: Codable {
    var username: String
    var password: String
    var displayName: String
    var role: String
    var personId: Int?
}

struct ScanCandidate: Codable, Identifiable, Hashable {
    var name: String?
    var dose: String?
    var slot: String?
    var prescriber: String?
    var id: String { "\(name ?? "")|\(dose ?? "")|\(slot ?? "")|\(prescriber ?? "")" }
}

struct ScanResult: Codable {
    var scanId: String
    var candidates: [ScanCandidate]
}

// MARK: - Wound log

struct Wound: Codable, Identifiable, Hashable {
    var id: Int
    var personId: Int
    var site: String
    var laterality: String      // left | right | na
    var firstNoticed: String?
    var cause: String?
    var carePlan: String?
    var status: String          // open | healed
    var healedAt: String?
    var createdAt: String
}

struct WoundIn: Codable {
    var site: String
    var laterality: String = "na"
    var firstNoticed: String?
    var cause: String?
    var carePlan: String?
    var status: String?         // only sent on update
}

/// Fixed wording for warning signs a person ticked. The app never decides this itself.
struct WoundFlags: Codable, Hashable {
    var level: String           // none | same_day | emergency
    var message: String?
    var reasons: [String]
}

struct WoundPhotoRef: Codable, Identifiable, Hashable {
    var id: Int
    var kind: String            // closeup | context
}

struct WoundEntry: Codable, Identifiable, Hashable {
    var id: Int
    var recordedAt: String
    var source: String          // caregiver | clinic
    var lengthCm: Double?
    var widthCm: Double?
    var depthCm: Double?
    var areaCm2: Double?
    var tissue: String?
    var drainageAmount: String?
    var drainageColour: String?
    var odour: Bool?
    var redness: Bool?
    var rednessCm: Double?
    var warmth: Bool?
    var swelling: Bool?
    var maceration: Bool?
    var pain: Int?
    var tempC: Double?
    var glucoseMmol: Double?
    var dressing: String?
    var offloadingWorn: Bool?
    var signs: [String]
    var clinicianNote: String?
    var note: String?
    var flags: WoundFlags
    var photos: [WoundPhotoRef]
}

struct WoundEntryIn: Codable {
    var recordedAt: String?     // local wall-clock, like appointments; the server default is UTC
    var source: String = "caregiver"
    var lengthCm: Double?
    var widthCm: Double?
    var depthCm: Double?
    var tissue: String?
    var drainageAmount: String?
    var drainageColour: String?
    var odour: Bool?
    var redness: Bool?
    var rednessCm: Double?
    var warmth: Bool?
    var swelling: Bool?
    var maceration: Bool?
    var pain: Int?
    var tempC: Double?
    var glucoseMmol: Double?
    var dressing: String?
    var offloadingWorn: Bool?
    var signs: [String] = []
    var clinicianNote: String?
    var note: String?
}

struct WoundDetail: Codable {
    var wound: Wound
    var entries: [WoundEntry]   // newest first
}

struct WoundSign: Codable, Identifiable, Hashable {
    var key: String
    var label: String
    var level: String           // same_day | emergency
    var id: String { key }
}

struct OkOut: Codable { var ok: Bool }
struct RemovedOut: Codable { var removed: Int }

/// Contact roles the server accepts (backend/app/models/contact.py CONTACT_ROLES).
enum ContactRole {
    static let all: [(value: String, icon: String, label: String)] = [
        ("family", "house.fill", "Family"),
        ("doctor", "stethoscope", "Doctor"),
        ("nurse", "cross.fill", "Nurse"),
        ("hospital_ward", "building.2.fill", "Hospital ward"),
        ("social_worker", "person.2.fill", "Social worker"),
        ("physiotherapist", "figure.strengthtraining.functional", "Physiotherapist"),
        ("occupational_therapist", "figure.walk", "Occupational therapist"),
        ("pharmacist", "pills.fill", "Pharmacist"),
        ("paramedics", "cross.case.fill", "Paramedics"),
        ("other", "person.fill", "Contact"),
    ]

    static func meta(_ role: String) -> (icon: String, label: String) {
        let hit = all.first { $0.value == role } ?? all.last!
        return (hit.icon, hit.label)
    }
}
