import SwiftUI

/// Today as a dashboard: who is in hospital, what needs attention, quick ways to log
/// something, then the day's appointments, rides and open to-dos.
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

    private var attention: [Nudge] { nudges.filter { $0.kind != "in_hospital" } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text(Format.day(Format.isoDate(Date())))
                    .fhFont(.big, weight: .bold)
                    .accessibilityAddTraits(.isHeader)

                ForEach(stays) { stay in
                    hospitalCard(stay)
                }

                if !attention.isEmpty {
                    ScreenHeading(text: "Needs attention")
                    ForEach(attention) { nudge in
                        nudgeCard(nudge)
                    }
                }

                if session.canEditSchedule {
                    quickAdd
                }

                if let data {
                    ScreenHeading(text: "Appointments")
                    if data.appointments.isEmpty {
                        Card { Text("Nothing scheduled today.").fhFont(.base) }
                    } else {
                        ForEach(data.appointments) { occurrence in
                            AppointmentCard(occurrence: occurrence, rideLabel: "Needs a ride")
                        }
                    }

                    if !data.openTodos.isEmpty {
                        ScreenHeading(text: "To-do")
                        ForEach(data.openTodos.prefix(5)) { todo in
                            todoRow(todo)
                        }
                        if data.openTodos.count > 5 {
                            Button("See all \(data.openTodos.count)") { nav.go(.lists, role: session.role) }
                                .fhFont(.base, weight: .semibold)
                                .frame(minHeight: 44)
                        }
                    }

                    if !data.upcomingBirthdays.isEmpty {
                        ScreenHeading(text: "Coming up")
                        ForEach(data.upcomingBirthdays) { upcoming in
                            Card(tint: .fete) {
                                Text("🎂 \(upcoming.name)'s birthday in \(upcoming.daysUntil) day\(upcoming.daysUntil == 1 ? "" : "s")"
                                     + (upcoming.turning.map { " (turning \($0))" } ?? ""))
                                    .fhFont(.base)
                            }
                        }
                    }
                } else if loadFailed {
                    LoadFailedCard { await load() }
                } else {
                    ProgressView().frame(maxWidth: .infinity)
                }
            }
            .padding(16)
        }
        .background(FH.canvas)
        .task { await load() }
        .refreshable { await load() }
        .alert("Add a to-do", isPresented: $showTodoPrompt) {
            TextField("What needs doing?", text: $newTodo)
            Button("Add") { Task { await addTodo() } }
            Button("Cancel", role: .cancel) { newTodo = "" }
        }
    }

    // MARK: - Sections

    private func hospitalCard(_ stay: Stay) -> some View {
        Card(tint: .care) {
            Text("🏥 \(people.name(stay.personId)) is in hospital")
                .fhFont(.base, weight: .bold)
            Text(stay.whereLine).fhFont(.base)
            Text(dayLine(stay)).fhFont(.small).foregroundStyle(FH.mutedInk)
            if let phone = stay.wardPhone, !phone.isEmpty {
                BigButton(title: "📞 Call the ward", icon: nil) { call(phone) }
            }
            if Screen.tabs(for: session.role).contains(.care) {
                Button {
                    people.select(id: stay.personId)
                    nav.go(.care, role: session.role)
                } label: {
                    Label("Open care log", systemImage: "cross.case.fill")
                        .fhFont(.base, weight: .semibold)
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
            }
        }
    }

    private func dayLine(_ stay: Stay) -> String {
        let admitted = "Admitted \(Format.shortDay(stay.admittedOn))"
        guard let day = Format.dayNumber(since: stay.admittedOn) else { return admitted }
        return "Day \(day) · \(admitted)"
    }

    private func nudgeCard(_ nudge: Nudge) -> some View {
        let target = Self.destination(for: nudge.kind)
        return Button {
            guard let target else { return }
            if nudge.personId != nil { people.select(id: nudge.personId) }
            nav.go(target, role: session.role)
        } label: {
            Card(tint: Self.tint(for: nudge.kind)) {
                HStack(alignment: .top, spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(nudge.title).fhFont(.base, weight: .bold)
                        Text(nudge.body).fhFont(.small).foregroundStyle(FH.mutedInk)
                    }
                    Spacer(minLength: 0)
                    if target != nil {
                        Image(systemName: "chevron.right").foregroundStyle(FH.mutedInk)
                    }
                }
                .multilineTextAlignment(.leading)
            }
        }
        .buttonStyle(.plain)
    }

    /// Where a needs-attention item leads. Kinds come from backend/app/services/care_brain.py.
    static func destination(for kind: String) -> Screen? {
        switch kind {
        case "meds_due", "pickup_due": return .medications
        case "ride_tomorrow": return .schedule
        case "bp_out_of_range", "bp_stale": return .bp
        case "questions_open", "note_unack", "in_hospital": return .care
        default: return nil
        }
    }

    static func tint(for kind: String) -> FH.Tint {
        switch kind {
        case "meds_due", "pickup_due": return .med
        case "ride_tomorrow": return .appt
        case "bill_due": return .bill
        case "note_unack", "questions_open": return .note
        default: return .care
        }
    }

    private var quickAdd: some View {
        VStack(alignment: .leading, spacing: 10) {
            ScreenHeading(text: "Quick add")
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    Chip(title: "Update", icon: NoteKind.update.icon) { compose(.update) }
                    Chip(title: "Question", icon: NoteKind.question.icon) { compose(.question) }
                    Chip(title: "Fall", icon: NoteKind.fall.icon) { compose(.fall) }
                    Chip(title: "BP reading", icon: "heart.fill") { nav.go(.bp, role: session.role) }
                    Chip(title: "To-do", icon: "checklist") { showTodoPrompt = true }
                }
            }
        }
    }

    private func compose(_ kind: NoteKind) {
        // If exactly one person is in hospital, that is who this is about.
        if stays.count == 1 { people.select(id: stays[0].personId) }
        nav.careComposer = kind
        nav.go(.care, role: session.role)
    }

    private func todoRow(_ todo: Todo) -> some View {
        Card {
            HStack(spacing: 14) {
                Button {
                    Task { await complete(todo) }
                } label: {
                    Image(systemName: "square")
                        .fhFont(.big, weight: .bold)
                        .foregroundStyle(FH.ink)
                        .frame(width: FH.minTouch, height: FH.minTouch)
                        .background(FH.secondary, in: RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Check off \(todo.text)")
                Text(todo.text).fhFont(.base)
                Spacer(minLength: 0)
            }
        }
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
        // Optimistic: drop it from the list now, put it back if the server says no.
        data?.openTodos.removeAll { $0.id == todo.id }
        do {
            let _: Todo = try await APIClient.shared.post("/api/todos/\(todo.id)/done", DoneIn(done: true))
            banners.confirm("Checked off ✓")
        } catch {
            banners.error(error.localizedDescription)
            await load()   // put the screen back in step with the server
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
            banners.error(error.localizedDescription)
        }
    }

    private func call(_ phone: String) {
        if let url = URL(string: "tel:\(Format.dialable(phone))") { UIApplication.shared.open(url) }
    }
}

/// Appointment card: time, title · location, ride badge (Today + Schedule).
struct AppointmentCard: View {
    var occurrence: Occurrence
    var rideLabel: String = "Ride"

    var body: some View {
        Card(tint: .appt) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(Format.time(occurrence.start))
                    .fhFont(.base, weight: .bold)
                VStack(alignment: .leading, spacing: 4) {
                    Text(occurrence.title + (occurrence.location.map { " · \($0)" } ?? ""))
                        .fhFont(.base)
                    if let notes = occurrence.notes, !notes.isEmpty {
                        Text(notes).fhFont(.small).foregroundStyle(.secondary)
                    }
                }
                Spacer(minLength: 0)
                if occurrence.needsRide {
                    Text("🚗 \(rideLabel)")
                        .fhFont(.small, weight: .bold)
                        .foregroundStyle(.white)
                        .padding(.horizontal, 10)
                        .padding(.vertical, 6)
                        .background(FH.brand, in: Capsule())
                        .accessibilityLabel("Needs a ride")
                }
            }
        }
    }
}
