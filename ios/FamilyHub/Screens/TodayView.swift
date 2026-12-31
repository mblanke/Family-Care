import SwiftUI

/// Today as a dashboard: who is in hospital, what needs attention, quick ways to log
/// something, then the day's appointments, open to-dos and birthdays.
struct TodayView: View {
    @Environment(AppSession.self) private var session
    @Environment(BannerCenter.self) private var banners
    @Environment(Navigator.self) private var nav
    @Environment(PeopleStore.self) private var people
    @State private var data: TodayData?
    @State private var nudges: [Nudge] = []
    @State private var stays: [Stay] = []
    @State private var loadFailed = false
    @State private var showTodoPrompt = false
    @State private var newTodo = ""
    /// Quick-add kind waiting for "who is this about?" when two or more people are in hospital.
    @State private var askWho: NoteKind?
    @Environment(\.fhScale) private var scale

    private var attention: [Nudge] { nudges.filter { $0.kind != "in_hospital" } }

    var body: some View {
        // Parent mode: three things only (pills, check-in, call). The rest is the family's dashboard.
        if session.role == .parent { ParentTodayView() } else { dashboard }
    }

    private var dashboard: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                ScreenHeading(text: "Today", sub: Format.day(Format.isoDate(Date())))

                Columns {
                    ForEach(stays) { stay in
                        hospitalCard(stay)
                    }

                    if !attention.isEmpty {
                        Card(title: "Needs attention", icon: "bell.fill") {
                            ForEach(attention) { nudge in
                                nudgeRow(nudge)
                            }
                        }
                    }

                    if session.canEditSchedule {
                        quickAdd
                    }

                    if let data {
                        Card(title: "Appointments", icon: "calendar") {
                            if data.appointments.isEmpty {
                                Text("Nothing scheduled today.").fhFont(.big)
                            }
                            ForEach(data.appointments) { occurrence in
                                AppointmentCard(occurrence: occurrence, people: people.people)
                            }
                        }
                    }
                } trailing: {
                    if let data {
                        if !data.openTodos.isEmpty {
                            Card(title: "To do", icon: "checklist") {
                                ForEach(data.openTodos.prefix(5)) { todo in
                                    HStack(spacing: 14) {
                                        CheckSquare(done: false, itemName: todo.text) {
                                            Task { await complete(todo) }
                                        }
                                        Text(todo.text).fhFont(.big)
                                        Spacer(minLength: 0)
                                    }
                                }
                                if data.openTodos.count > 5 {
                                    BigButton(title: "See all \(data.openTodos.count)", icon: "checklist",
                                              variant: .secondary, fullWidth: false) {
                                        nav.go(.lists, role: session.role)
                                    }
                                }
                            }
                        }

                        if !data.upcomingBirthdays.isEmpty {
                            Card(title: "Coming up", icon: "birthday.cake.fill") {
                                ForEach(data.upcomingBirthdays) { upcoming in
                                    HStack(alignment: .firstTextBaseline, spacing: 14) {
                                        Image(systemName: "birthday.cake.fill")
                                            .font(.system(size: 28))
                                            .foregroundStyle(FH.brand)
                                            .accessibilityHidden(true)
                                        Text(birthdayLine(upcoming)).fhFont(.big)
                                    }
                                }
                            }
                        }
                    }
                }

                if data == nil && loadFailed {
                    Card {
                        InlineError(text: "Couldn't load today's plan.")
                        BigButton(title: "Try again", icon: "arrow.clockwise", variant: .secondary, fullWidth: false) {
                            Task { await load() }
                        }
                    }
                } else if data == nil {
                    ProgressView().frame(maxWidth: .infinity)
                }
            }
            .padding(16)
        }
        .groundBackground()
        .task { await load() }
        .refreshable { await load() }
        .alert("Add a to-do", isPresented: $showTodoPrompt) {
            TextField("What needs doing?", text: $newTodo)
            Button("Add") { Task { await addTodo() } }
            Button("Cancel", role: .cancel) { newTodo = "" }
        }
        .confirmationDialog("Who is this about?", isPresented: Binding(
            get: { askWho != nil },
            set: { if !$0 { askWho = nil } }
        ), titleVisibility: .visible) {
            ForEach(stays) { stay in
                Button(people.name(stay.personId)) {
                    if let kind = askWho { openComposer(kind, for: stay.personId) }
                }
            }
            Button("Cancel", role: .cancel) {}
        }
    }

    // MARK: - Sections

    private func hospitalCard(_ stay: Stay) -> some View {
        Card(title: "\(people.name(stay.personId)) is in hospital", icon: "cross.case.fill", tint: .care) {
            Text(stay.whereLine).fhFont(.big, weight: .bold)
            Text(dayLine(stay)).fhFont(.base).foregroundStyle(FH.inkSoft)
            if let phone = stay.wardPhone, !phone.isEmpty {
                BigButton(title: "Call the ward", icon: "phone.fill", variant: .confirm) { call(phone) }
            }
            if Screen.tabs(for: session.role).contains(.care) {
                BigButton(title: "Open care log", icon: "cross.case.fill", variant: .secondary) {
                    people.select(id: stay.personId)
                    nav.go(.care, role: session.role)
                }
            }
        }
    }

    private func dayLine(_ stay: Stay) -> String {
        let admitted = "Admitted \(Format.shortDay(stay.admittedOn))"
        guard let day = Format.dayNumber(since: stay.admittedOn) else { return admitted }
        return "Day \(day) · \(admitted)"
    }

    @ViewBuilder
    private func nudgeRow(_ nudge: Nudge) -> some View {
        // Only a nudge that leads somewhere this account can open is a button.
        if let target = Self.destination(for: nudge.kind, role: session.role) {
            Button {
                if nudge.personId != nil { people.select(id: nudge.personId) }
                nav.go(target, role: session.role)
            } label: {
                nudgeBody(nudge, tappable: true)
            }
            .buttonStyle(PressableStyle())
        } else {
            nudgeBody(nudge, tappable: false)
                .accessibilityElement(children: .combine)
        }
    }

    private func nudgeBody(_ nudge: Nudge, tappable: Bool) -> some View {
            Well {
                HStack(alignment: .center, spacing: 12) {
                    Image(systemName: Self.icon(for: nudge.kind))
                        .font(.system(size: 26, weight: .semibold))
                        .foregroundStyle(FH.brandDark)
                        .frame(width: 36)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(nudge.title).fhFont(.base, weight: .bold).foregroundStyle(FH.ink)
                        Text(nudge.body).fhFont(.small).foregroundStyle(FH.inkSoft)
                    }
                    .multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                    if tappable {
                        Image(systemName: "chevron.right").foregroundStyle(FH.inkSoft)
                    }
                }
            }
    }

    /// Where a needs-attention item leads for this role: nil when there is no screen for it, or
    /// the role can't open that screen. Kinds come from backend/app/services/care_brain.py.
    static func destination(for kind: String, role: Role = .admin) -> Screen? {
        guard let screen = screen(for: kind), Screen.reachable(screen, for: role) else { return nil }
        return screen
    }

    private static func screen(for kind: String) -> Screen? {
        switch kind {
        case "meds_due", "pickup_due": return .medications
        case "ride_tomorrow": return .schedule
        case "bp_out_of_range", "bp_stale": return .bp
        case "questions_open", "note_unack", "in_hospital": return .care
        default: return nil
        }
    }

    static func icon(for kind: String) -> String {
        switch kind {
        case "meds_due", "pickup_due": return "pills.fill"
        case "ride_tomorrow": return "car.fill"
        case "bp_out_of_range", "bp_stale": return "heart.fill"
        case "bill_due": return "dollarsign.circle.fill"
        case "questions_open": return "questionmark.circle.fill"
        case "note_unack": return "note.text"
        case "checkin_missing": return "hand.wave.fill"
        default: return "bell.fill"
        }
    }

    private var quickAdd: some View {
        Card(title: "Quick add", icon: "plus.circle.fill") {
            FlowLayout(spacing: 8) {
                FilterChip(title: "Update", icon: NoteKind.update.icon) { compose(.update) }
                FilterChip(title: "Question", icon: NoteKind.question.icon) { compose(.question) }
                FilterChip(title: "Fall", icon: NoteKind.fall.icon) { compose(.fall) }
                FilterChip(title: "BP reading", icon: "heart.fill") { nav.go(.bp, role: session.role) }
                FilterChip(title: "To-do", icon: "checklist") { showTodoPrompt = true }
            }
            .padding(.vertical, 4)
        }
    }

    /// One person in hospital: it's about them. Two or more: ask. None: the care log's own
    /// person picker decides, and the form's title names who it is for.
    private func compose(_ kind: NoteKind) {
        if stays.count > 1 {
            askWho = kind
        } else {
            openComposer(kind, for: stays.first?.personId)
        }
    }

    private func openComposer(_ kind: NoteKind, for personId: Int?) {
        if let personId { people.select(id: personId) }
        nav.careComposer = kind
        nav.go(.care, role: session.role)
    }

    private func birthdayLine(_ upcoming: Upcoming) -> AttributedString {
        var name = AttributedString("\(upcoming.name)'s birthday")
        name.font = FH.font(.big, weight: .bold, display: false, scale: scale)
        let when = upcoming.daysUntil == 0 ? " is today!" : " \(Format.daysUntil(upcoming.daysUntil))"
        let turning = upcoming.turning.map { " (turning \($0))" } ?? ""
        return name + AttributedString(when + turning)
    }

    // MARK: - Data

    private func load() async {
        do {
            data = try await APIClient.shared.get("/api/today")
            loadFailed = false
        } catch {
            if data == nil { loadFailed = true }
        }
        // Optional extras: an older server without these simply shows fewer cards.
        if let feed: CareFeed = try? await APIClient.shared.get("/api/care/feed") {
            nudges = feed.nudges
        }
        await people.load()
        var current: [Stay] = []
        for person in people.people {
            if let list: [Stay] = try? await APIClient.shared.get("/api/people/\(person.id)/stays") {
                current += list.filter(\.isCurrent).prefix(1)
            }
        }
        stays = current
    }

    private func complete(_ todo: Todo) async {
        struct DoneIn: Encodable { var done: Bool }
        // Optimistic: drop it from the list now; on failure reload to match the server.
        data?.openTodos.removeAll { $0.id == todo.id }
        do {
            let _: Todo = try await APIClient.shared.post("/api/todos/\(todo.id)/done", DoneIn(done: true))
            banners.confirm("Checked off") {
                let _: Todo? = try? await APIClient.shared.post("/api/todos/\(todo.id)/done", DoneIn(done: false))
                await load()
            }
        } catch {
            banners.error("Couldn't save. Please try again.")
            await load()
        }
    }

    private func addTodo() async {
        let text = newTodo.trimmingCharacters(in: .whitespaces)
        newTodo = ""
        guard !text.isEmpty else { return }
        struct TodoIn: Encodable { var text: String }
        do {
            let _: Todo = try await APIClient.shared.post("/api/todos", TodoIn(text: text))
            banners.confirm("Added to the list")
            await load()
        } catch {
            banners.error("Couldn't add the item. Please try again.")
        }
    }

    private func call(_ phone: String) {
        if let url = URL(string: "tel:\(Format.dialable(phone))") { UIApplication.shared.open(url) }
    }
}

/// Appointment row: chrome time chip, title over location, person chip, ride badge (Today + Schedule).
struct AppointmentCard: View {
    var occurrence: Occurrence
    var people: [Person] = []

    private var who: [Person] {
        occurrence.forBoth ? people : people.filter { $0.id == occurrence.personId }
    }

    var body: some View {
        Well {
            HStack(alignment: .center, spacing: 14) {
                Chip(text: Format.time(occurrence.start), display: true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(occurrence.title).fhFont(.big, weight: .bold)
                    if let location = occurrence.location, !location.isEmpty {
                        Text(location).fhFont(.base).foregroundStyle(FH.inkSoft)
                    }
                    if let notes = occurrence.notes, !notes.isEmpty {
                        Text(notes).fhFont(.small).foregroundStyle(FH.inkSoft)
                    }
                }
                Spacer(minLength: 0)
            }
            if !who.isEmpty || occurrence.needsRide {
                HStack(spacing: 8) {
                    ForEach(who) { person in
                        PersonBadge(person: person)
                    }
                    if occurrence.needsRide {
                        RideBadge(driver: occurrence.driverName)
                    }
                }
            }
        }
    }
}
