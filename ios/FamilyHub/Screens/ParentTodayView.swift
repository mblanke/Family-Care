import SwiftUI

/// Parent mode's Today: three things, in the order of the morning: today's pills,
/// "we're doing fine", and a way to reach family. The family dashboard (attention, quick add,
/// to-dos, birthdays) stays out of it. Mirrors frontend/src/parent/ParentToday.tsx.
struct ParentTodayView: View {
    @Environment(BannerCenter.self) private var banners
    @Environment(PeopleStore.self) private var people
    @State private var data: TodayData?
    @State private var contacts: [Contact]?
    @State private var loadFailed = false
    @State private var contactsFailed = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                ScreenHeading(text: Self.greeting(for: Date()), sub: Format.day(Format.isoDate(Date())))

                // Context, not a fourth task: the one thing on the calendar a parent needs to know.
                if let next = Self.nextAppointment(data?.appointments ?? [], now: Date()) {
                    Label("\(Format.time(next.start)) · \(next.title)", systemImage: "calendar")
                        .fhFont(.big, weight: .bold)
                }

                if let me = people.people.first(where: { $0.id == people.ownPersonId }) {
                    PillboxCard(person: me, who: "you")
                }

                if let data {
                    checkin(done: data.checkedInToday == true)
                } else if loadFailed {
                    Card {
                        InlineError(text: "Couldn't load today.")
                        BigButton(title: "Try again", icon: "arrow.clockwise", variant: .secondary, fullWidth: false) {
                            Task { await load() }
                        }
                    }
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }

                callCard
            }
            .padding(16)
        }
        .groundBackground()
        .task { await load() }
        .refreshable { await load() }
    }

    // MARK: - Check-in

    @ViewBuilder
    private func checkin(done: Bool) -> some View {
        if done {
            Label("Checked in. Have a lovely day.", systemImage: "checkmark")
                .fhFont(.base, weight: .bold)
                .foregroundStyle(FH.confirm)
                .accessibilityAddTraits(.isStaticText)
        } else {
            Button {
                Task { await checkIn() }
            } label: {
                Label("We're doing fine today", systemImage: "sun.max.fill")
                    .fhFont(.big, weight: .bold)
                    .foregroundStyle(FH.Tint.fete.ink)
                    .frame(maxWidth: .infinity, minHeight: 80)
                    .background {
                        let shape = RoundedRectangle(cornerRadius: FH.cardRadius, style: .continuous)
                        shape.fill(FH.Tint.fete.bg).overlay(shape.strokeBorder(FH.Tint.fete.border, lineWidth: 2))
                    }
            }
            .buttonStyle(.plain)
        }
    }

    private func checkIn() async {
        struct CheckinOut: Decodable { var ok: Bool }
        data?.checkedInToday = true  // optimistic; the server call is idempotent
        do {
            let _: CheckinOut = try await APIClient.shared.post("/api/checkin")
        } catch {
            data?.checkedInToday = false
            banners.error("Couldn't send your check-in. Please try again.")
        }
    }

    // MARK: - Call

    private var callCard: some View {
        Card(title: "Call", icon: "phone.fill") {
            if let contacts {
                let family = Self.family(contacts)
                let emergency = Self.emergency(contacts)
                if family.isEmpty {
                    Text("No family numbers yet. The family can add theirs under Contacts, as \"Family\".")
                        .fhFont(.base).foregroundStyle(FH.inkSoft)
                }
                ForEach(family) { contact in
                    BigButton(title: contact.name, icon: "phone.fill", variant: .confirm) { call(contact.phone) }
                        .accessibilityLabel("Call \(contact.name)")
                }
                if !emergency.isEmpty {
                    Label("Emergency", systemImage: "exclamationmark.triangle.fill")
                        .fhFont(.base, weight: .bold)
                        .foregroundStyle(FH.danger)
                        .padding(.top, 8)
                    ForEach(emergency) { contact in
                        BigButton(title: contact.name, icon: "phone.fill", variant: .danger) { call(contact.phone) }
                            .accessibilityLabel("Call \(contact.name), emergency")
                    }
                }
            } else if contactsFailed {
                InlineError(text: "Couldn't load your contacts.")
                BigButton(title: "Try again", icon: "arrow.clockwise", variant: .secondary, fullWidth: false) {
                    Task { await load() }
                }
            } else {
                ProgressView().frame(maxWidth: .infinity)
            }
        }
    }

    private func call(_ phone: String) {
        if let url = URL(string: "tel:\(Format.dialable(phone))") { UIApplication.shared.open(url) }
    }

    // MARK: - Pure helpers (unit-tested)

    static func greeting(for date: Date) -> String {
        let hour = Calendar.current.component(.hour, from: date)
        if hour < 12 { return "Good morning" }
        if hour < 17 { return "Good afternoon" }
        return "Good evening"
    }

    /// The first appointment still ahead today. Naive ISO strings compare correctly as text.
    static func nextAppointment(_ list: [Occurrence], now: Date) -> Occurrence? {
        let nowIso = Format.isoDateTime(now)
        return list.filter { $0.start > nowIso }.min { $0.start < $1.start }
    }

    static func family(_ contacts: [Contact]) -> [Contact] { contacts.filter { $0.role == "family" } }
    static func emergency(_ contacts: [Contact]) -> [Contact] {
        contacts.filter { $0.isEmergency && $0.role != "family" }
    }

    // MARK: - Data

    private func load() async {
        do {
            data = try await APIClient.shared.get("/api/today")
            loadFailed = false
        } catch {
            if data == nil { loadFailed = true }
        }
        do {
            contacts = try await APIClient.shared.get("/api/contacts")
            contactsFailed = false
        } catch {
            if contacts == nil { contactsFailed = true }
        }
        await people.load()
    }
}
