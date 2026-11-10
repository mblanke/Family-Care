import SwiftUI

/// The care log for one person: the current hospital stay, and dated entries of what
/// staff said, questions to ask, falls, and discharge items. Records only, never advice.
struct CareLogView: View {
    @Environment(AppSession.self) private var session
    @Environment(BannerCenter.self) private var banners
    @Environment(Navigator.self) private var nav
    @Environment(PeopleStore.self) private var people
    @State private var notes: [CareNote] = []
    @State private var stays: [Stay] = []
    @State private var filter: NoteKind?
    @State private var loadFailed = false
    @State private var loaded = false
    @State private var composer: NoteKind?
    @State private var stayEditor: StayEditor?
    @State private var pendingDelete: CareNote?

    /// Sheet payload: nil stay = new admission.
    struct StayEditor: Identifiable {
        var stay: Stay?
        var id: Int { stay?.id ?? 0 }
    }

    private var currentStay: Stay? { stays.first(where: \.isCurrent) }
    private var pastStays: [Stay] { stays.filter { !$0.isCurrent } }
    private var shown: [CareNote] { CareLog.filtered(notes, by: filter) }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                PersonPicker(store: people)

                if loadFailed {
                    LoadFailedCard { await load() }
                }

                stayCard

                BigButton(title: "Add to care log", icon: "plus") { composer = filter ?? .update }

                filterChips

                if shown.isEmpty && loaded {
                    Card {
                        Text(filter == nil ? "Nothing logged yet." : "No \(filter!.plural.lowercased()) logged.")
                            .fhFont(.base)
                    }
                }
                ForEach(shown) { note in
                    noteCard(note)
                }

                if Screen.sidebar(for: session.role).contains(.summary) {
                    BigButton(title: "Summary for staff", icon: "doc.text.fill", background: FH.Tint.med.ink) {
                        nav.go(.summary, role: session.role)
                    }
                }

                if !pastStays.isEmpty {
                    ScreenHeading(text: "Earlier stays")
                    ForEach(pastStays) { stay in
                        Card {
                            Text(stay.whereLine).fhFont(.base, weight: .semibold)
                            Text("\(Format.shortDay(stay.admittedOn)) – \(Format.shortDay(stay.dischargedOn ?? ""))")
                                .fhFont(.small).foregroundStyle(FH.mutedInk)
                            if let reason = stay.reason, !reason.isEmpty {
                                Text(reason).fhFont(.small).foregroundStyle(FH.mutedInk)
                            }
                            if session.canEditSchedule {
                                Button("Edit") { stayEditor = StayEditor(stay: stay) }
                                    .fhFont(.small, weight: .semibold)
                                    .frame(minHeight: 44)
                            }
                        }
                    }
                }
            }
            .padding(16)
        }
        .background(FH.canvas)
        .task { await people.load(); await load(); openRequestedComposer() }
        .refreshable { await load() }
        .onChange(of: people.selected?.id) { notes = []; stays = []; loaded = false; Task { await load() } }
        .onChange(of: nav.careComposer) { openRequestedComposer() }
        .sheet(item: $composer) { kind in
            CareNoteSheet(person: people.selected, kind: kind) { await load() }
        }
        .sheet(item: $stayEditor) { editor in
            StaySheet(person: people.selected, existing: editor.stay) { await load() }
        }
        .confirmationDialog("Delete this entry?", isPresented: Binding(
            get: { pendingDelete != nil },
            set: { if !$0 { pendingDelete = nil } }
        ), titleVisibility: .visible) {
            Button("Delete", role: .destructive) {
                if let note = pendingDelete { Task { await remove(note) } }
            }
            Button("Keep it", role: .cancel) {}
        }
    }

    /// Today's quick-add buttons ask for the composer through the navigator.
    private func openRequestedComposer() {
        if let kind = nav.careComposer {
            nav.careComposer = nil
            composer = kind
        }
    }

    // MARK: - Sections

    @ViewBuilder
    private var stayCard: some View {
        if let stay = currentStay {
            Card(tint: .care) {
                Text("🏥 In hospital").fhFont(.base, weight: .bold)
                Text(stay.whereLine).fhFont(.base)
                if let day = Format.dayNumber(since: stay.admittedOn) {
                    Text("Day \(day) · Admitted \(Format.shortDay(stay.admittedOn))")
                        .fhFont(.small).foregroundStyle(FH.mutedInk)
                }
                if let reason = stay.reason, !reason.isEmpty {
                    Text(reason).fhFont(.small).foregroundStyle(FH.mutedInk)
                }
                if let phone = stay.wardPhone, !phone.isEmpty {
                    BigButton(title: "📞 Call the ward", icon: nil) {
                        if let url = URL(string: "tel:\(Format.dialable(phone))") { UIApplication.shared.open(url) }
                    }
                }
                if session.canEditSchedule {
                    Button("Edit stay or discharge") { stayEditor = StayEditor(stay: stay) }
                        .fhFont(.base, weight: .semibold)
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
            }
        } else if session.canEditSchedule && loaded {
            Button {
                stayEditor = StayEditor(stay: nil)
            } label: {
                Label("Add a hospital stay", systemImage: "bed.double.fill")
                    .fhFont(.base, weight: .semibold)
                    .foregroundStyle(FH.ink)
                    .frame(maxWidth: .infinity, minHeight: FH.minTouch)
                    .background(FH.secondary, in: RoundedRectangle(cornerRadius: 14))
            }
            .buttonStyle(.plain)
        }
    }

    private var filterChips: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                Chip(title: "All", selected: filter == nil) { filter = nil }
                ForEach(NoteKind.loggable) { kind in
                    Chip(title: CareLog.chipTitle(kind, in: notes), icon: kind.icon, selected: filter == kind) {
                        filter = kind
                    }
                }
            }
        }
    }

    private func noteCard(_ note: CareNote) -> some View {
        let kind = note.noteKind
        return Card(tint: CareLog.tint(for: kind)) {
            HStack(alignment: .top, spacing: 12) {
                if kind.canResolve {
                    Button {
                        Task { await toggleResolved(note) }
                    } label: {
                        Image(systemName: note.isResolved ? "checkmark.square.fill" : "square")
                            .fhFont(.big, weight: .bold)
                            .foregroundStyle(note.isResolved ? FH.confirm : FH.ink)
                            .frame(width: FH.minTouch, height: FH.minTouch)
                            .background(FH.paper, in: RoundedRectangle(cornerRadius: 12))
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(note.isResolved ? "Mark as not done: \(note.body)" : "Check off: \(note.body)")
                }
                VStack(alignment: .leading, spacing: 6) {
                    Label(kind.label, systemImage: kind.icon)
                        .fhFont(.small, weight: .bold)
                        .foregroundStyle(CareLog.tint(for: kind).ink)
                    Text(note.body)
                        .fhFont(.base)
                        .strikethrough(note.isResolved)
                    Text(CareLog.byline(note))
                        .fhFont(.small)
                        .foregroundStyle(FH.mutedInk)
                }
                Spacer(minLength: 0)
                if session.isAdmin || session.user?.id == note.authorUserId {
                    Button {
                        pendingDelete = note
                    } label: {
                        Image(systemName: "trash")
                            .fhFont(.base)
                            .foregroundStyle(FH.danger)
                            .frame(width: 44, height: 44)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Delete entry")
                }
            }
        }
        .opacity(note.isResolved ? 0.7 : 1)
    }

    // MARK: - Data

    private func load() async {
        guard let person = people.selected else { return }
        do {
            let list: [CareNote] = try await APIClient.shared.get("/api/people/\(person.id)/notes")
            guard person.id == people.selected?.id else { return }
            notes = list
            loadFailed = false
        } catch {
            loadFailed = true
        }
        if let list: [Stay] = try? await APIClient.shared.get("/api/people/\(person.id)/stays"),
           person.id == people.selected?.id {
            stays = list
        }
        loaded = true
    }

    private func toggleResolved(_ note: CareNote) async {
        // Optimistic: flip the box now, undo if the server refuses.
        if let i = notes.firstIndex(where: { $0.id == note.id }) {
            notes[i].resolvedAt = note.isResolved ? nil : Format.isoDateTime(Date())
        }
        do {
            let updated: CareNote = try await APIClient.shared.post(
                "/api/notes/\(note.id)/resolve", ResolveIn(resolved: !note.isResolved))
            if let i = notes.firstIndex(where: { $0.id == note.id }) { notes[i] = updated }
        } catch {
            await load()   // put the screen back in step with the server
            banners.error(error.localizedDescription)
        }
    }

    private func remove(_ note: CareNote) async {
        do {
            let _: OkOut = try await APIClient.shared.delete("/api/notes/\(note.id)")
            notes.removeAll { $0.id == note.id }
        } catch {
            banners.error(error.localizedDescription)
        }
    }
}

/// Pure helpers for the care log (unit-tested).
enum CareLog {
    /// Entries of one kind (or all), newest first by when they happened, not when they were typed in.
    static func filtered(_ notes: [CareNote], by kind: NoteKind?, timeZone: TimeZone = .current) -> [CareNote] {
        let kept = kind.map { k in notes.filter { $0.noteKind == k } } ?? notes
        return kept.sorted {
            let (a, b) = (when($0, timeZone: timeZone), when($1, timeZone: timeZone))
            return a == b ? $0.id > $1.id : a > b
        }
    }

    /// "Questions (2)" counts what is still open; other kinds show no count.
    static func chipTitle(_ kind: NoteKind, in notes: [CareNote]) -> String {
        guard kind.canResolve else { return kind.plural }
        let open = notes.filter { $0.noteKind == kind && !$0.isResolved }.count
        return open > 0 ? "\(kind.plural) (\(open))" : kind.plural
    }

    /// When it happened, in the phone's wall clock: the entered time if there is one,
    /// otherwise the server's UTC stamp converted.
    static func when(_ note: CareNote, timeZone: TimeZone = .current) -> String {
        note.occurredAt ?? Format.utcToLocal(note.createdAt, timeZone: timeZone)
    }

    /// "November 9, 2:05 pm · Dr. Roy · logged by Marc"
    static func byline(_ note: CareNote, timeZone: TimeZone = .current) -> String {
        var parts = [Format.dayAndTime(when(note, timeZone: timeZone))]
        if let staff = note.staffName, !staff.isEmpty { parts.append(staff) }
        parts.append("logged by \(note.authorName)")
        return parts.joined(separator: " · ")
    }

    static func tint(for kind: NoteKind) -> FH.Tint {
        switch kind {
        case .update: return .med
        case .question: return .appt
        case .fall: return .care
        case .discharge: return .bill
        case .note: return .note
        }
    }
}

extension NoteKind {
    var prompt: String {
        switch self {
        case .update: return "What did they say?"
        case .question: return "What do you want to ask?"
        case .fall: return "What happened?"
        case .discharge: return "What has to happen before or after going home?"
        case .note: return "Note"
        }
    }
}

struct CareNoteSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(BannerCenter.self) private var banners
    var person: Person?
    var onSaved: () async -> Void

    @State private var kind: NoteKind
    @State private var text = ""
    @State private var staffName = ""
    @State private var when = Date()
    @State private var team: [Contact] = []
    @State private var errorText: String?
    @State private var saving = false
    @FocusState private var bodyFocused: Bool

    init(person: Person?, kind: NoteKind, onSaved: @escaping () async -> Void) {
        self.person = person
        self.onSaved = onSaved
        _kind = State(initialValue: kind)
    }

    private var asksWho: Bool { kind == .update || kind == .discharge }
    private var asksWhen: Bool { kind == .update || kind == .fall }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("Kind", selection: $kind) {
                        ForEach(NoteKind.loggable) { Text($0.label).tag($0) }
                    }
                    .pickerStyle(.segmented)
                }
                Section {
                    TextField(kind.prompt, text: $text, axis: .vertical)
                        .lineLimit(4...12)
                        .focused($bodyFocused)
                } footer: {
                    Text("Tap the microphone on the keyboard to dictate. This is a record of what was said, not medical advice.")
                }
                if asksWho {
                    Section("Who said it (optional)") {
                        TextField("Name or role", text: $staffName)
                        if !team.isEmpty {
                            ScrollView(.horizontal, showsIndicators: false) {
                                HStack(spacing: 8) {
                                    ForEach(team) { contact in
                                        Chip(title: contact.name, selected: staffName == contact.name) {
                                            staffName = contact.name
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                if asksWhen {
                    Section {
                        DatePicker(kind == .fall ? "When it happened" : "When", selection: $when, in: ...Date())
                    }
                }
                if let errorText {
                    Text(errorText).foregroundStyle(FH.danger)
                }
            }
            .fhFont(.base)
            .navigationTitle(person.map { "\($0.name): care log" } ?? "Care log")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { Task { await save() } }
                        .disabled(saving || person == nil || text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .task {
                bodyFocused = true
                if let all: [Contact] = try? await APIClient.shared.get("/api/contacts") {
                    team = all.filter { $0.personId == person?.id }
                }
            }
        }
    }

    private func save() async {
        guard let person else { return }
        saving = true
        defer { saving = false }
        let staff = staffName.trimmingCharacters(in: .whitespaces)
        let body = CareNoteIn(
            body: text.trimmingCharacters(in: .whitespacesAndNewlines),
            kind: kind.rawValue,
            staffName: asksWho && !staff.isEmpty ? staff : nil,
            occurredAt: Format.isoDateTime(asksWhen ? when : Date()))
        do {
            let _: CareNote = try await APIClient.shared.post("/api/people/\(person.id)/notes", body)
            banners.confirm("\(kind.label) logged")
            await onSaved()
            dismiss()
        } catch {
            errorText = error.localizedDescription
        }
    }
}

struct StaySheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(BannerCenter.self) private var banners
    var person: Person?
    var existing: Stay?
    var onSaved: () async -> Void

    @State private var hospital = ""
    @State private var ward = ""
    @State private var room = ""
    @State private var wardPhone = ""
    @State private var reason = ""
    @State private var admitted = Date()
    @State private var discharged = false
    @State private var dischargedOn = Date()
    @State private var errorText: String?
    @State private var saving = false

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Hospital", text: $hospital)
                    TextField("Ward or unit (optional)", text: $ward)
                    TextField("Room (optional)", text: $room)
                    TextField("Ward phone (optional)", text: $wardPhone).keyboardType(.phonePad)
                }
                Section {
                    TextField("Reason for the stay (optional)", text: $reason, axis: .vertical)
                        .lineLimit(1...4)
                    DatePicker("Admitted", selection: $admitted, in: ...Date(), displayedComponents: .date)
                }
                Section {
                    Toggle("Discharged", isOn: $discharged)
                    if discharged {
                        DatePicker("Went home", selection: $dischargedOn, in: admitted..., displayedComponents: .date)
                    }
                }
                if let errorText {
                    Text(errorText).foregroundStyle(FH.danger)
                }
            }
            .fhFont(.base)
            .navigationTitle(existing == nil ? "Add hospital stay" : "Edit hospital stay")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { Task { await save() } }
                        .disabled(saving || person == nil || hospital.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .onAppear(perform: fill)
        }
    }

    private func fill() {
        guard let existing else { return }
        hospital = existing.hospital
        ward = existing.ward ?? ""
        room = existing.room ?? ""
        wardPhone = existing.wardPhone ?? ""
        reason = existing.reason ?? ""
        admitted = Format.date(fromDay: existing.admittedOn) ?? Date()
        if let out = existing.dischargedOn {
            discharged = true
            dischargedOn = Format.date(fromDay: out) ?? Date()
        }
    }

    private func save() async {
        guard let person else { return }
        saving = true
        defer { saving = false }
        func opt(_ s: String) -> String? {
            let t = s.trimmingCharacters(in: .whitespaces)
            return t.isEmpty ? nil : t
        }
        let body = StayIn(hospital: hospital.trimmingCharacters(in: .whitespaces), ward: opt(ward), room: opt(room),
                          wardPhone: opt(wardPhone), reason: opt(reason),
                          admittedOn: Format.isoDate(admitted),
                          dischargedOn: discharged ? Format.isoDate(max(dischargedOn, admitted)) : nil)
        do {
            if let existing {
                let _: Stay = try await APIClient.shared.put("/api/stays/\(existing.id)", body)
            } else {
                let _: Stay = try await APIClient.shared.post("/api/people/\(person.id)/stays", body)
            }
            banners.confirm(discharged ? "Stay saved" : "\(person.name): stay saved")
            await onSaved()
            dismiss()
        } catch {
            errorText = error.localizedDescription
        }
    }
}
