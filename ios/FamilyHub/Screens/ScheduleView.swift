import SwiftUI

struct ScheduleView: View {
    @Environment(AppSession.self) private var session
    @Environment(BannerCenter.self) private var banners
    @State private var week: WeekData?
    @State private var people: [Person] = []
    @State private var showAdd = false
    @State private var editing: Occurrence?
    @State private var loadFailed = false
    @State private var claiming = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                ScreenHeading(text: "The next 7 days")

                if let week {
                    // Driver roll-up
                    Card(title: "Rides this week", icon: "car.fill") {
                        if week.driverRuns.isEmpty {
                            Text("No rides needed this week.").fhFont(.big)
                        } else {
                            ForEach(RideRules.sorted(week.driverRuns)) { run in rideRow(run) }
                        }
                    }
                    .overlay(RoundedRectangle(cornerRadius: FH.cardRadius, style: .continuous)
                                .strokeBorder(FH.brand.opacity(0.5), lineWidth: 2))

                    if session.canEditSchedule {
                        BigButton(title: "Add appointment", icon: "plus", fullWidth: false) {
                            showAdd = true
                        }
                    }

                    CardGrid {
                        ForEach(week.days) { day in
                            Card(title: Format.day(day.date)) {
                                if day.appointments.isEmpty {
                                    Text("Nothing scheduled").fhFont(.base).foregroundStyle(FH.inkSoft)
                                }
                                ForEach(day.appointments) { occurrence in
                                    if session.canEditSchedule {
                                        Button {
                                            editing = occurrence
                                        } label: {
                                            AppointmentCard(occurrence: occurrence, people: people)
                                        }
                                        .buttonStyle(.plain)
                                        .accessibilityHint("Opens the appointment to edit it")
                                    } else {
                                        AppointmentCard(occurrence: occurrence, people: people)
                                    }
                                }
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
        .groundBackground()
        .task { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $showAdd) {
            AppointmentFormSheet(people: people, editing: nil) { await load() }
        }
        // item, not isPresented: that opened a blank form with the previous `editing`.
        .sheet(item: $editing) { occurrence in
            AppointmentFormSheet(people: people, editing: occurrence) { await load() }
        }
    }

    @ViewBuilder
    private func rideRow(_ run: Occurrence) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 12) {
                Chip(text: Format.time(run.start))
                VStack(alignment: .leading, spacing: 0) {
                    Text(run.title).fhFont(.big)
                    Text(Format.day(String(run.start.prefix(10))) + (run.location.map { " · \($0)" } ?? ""))
                        .fhFont(.base)
                        .foregroundStyle(FH.inkSoft)
                    Text(run.driverName.map { "\($0) is driving" } ?? "Still needs a driver")
                        .fhFont(.base, weight: .bold)
                }
            }
            if session.canEditSchedule && RideRules.canClaim(run, now: Date()) {
                let claimed = run.driverName != nil
                BigButton(title: claimed ? "Can't anymore" : "I'll drive", icon: claimed ? nil : "car.fill",
                          variant: claimed ? .secondary : .primary, fullWidth: false) {
                    Task { await claimRide(run, claim: !claimed) }
                }
                .disabled(claiming)
                .accessibilityLabel("\(claimed ? "Can't drive anymore" : "I'll drive"), \(run.title)")
            }
        }
    }

    private func claimRide(_ run: Occurrence, claim: Bool) async {
        struct ClaimIn: Encodable { var claim: Bool; var on: String }
        claiming = true
        defer { claiming = false }
        do {
            let _: OkOut = try await APIClient.shared.post("/api/appointments/\(run.appointmentId)/ride-claim",
                                                           ClaimIn(claim: claim, on: String(run.start.prefix(10))))
            banners.confirm(claim ? "Thanks — you're driving" : "Ride released")
            await load()
        } catch {
            banners.error(ErrorCopy.message(for: error))
        }
    }

    private func load() async {
        async let weekReq: WeekData? = try? APIClient.shared.get("/api/week")
        async let peopleReq: [Person]? = try? APIClient.shared.get("/api/people")
        if let data = await weekReq { week = data; loadFailed = false } else if week == nil { loadFailed = true }
        if let list = await peopleReq { people = list }
    }
}

// MARK: - Add/edit appointment (mirrors AppointmentForm.tsx)

struct AppointmentFormSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(BannerCenter.self) private var banners
    var people: [Person]
    var editing: Occurrence?
    var onSaved: () async -> Void

    @State private var title = ""
    @State private var date = Date()
    @State private var startTime = Date()
    @State private var hasEnd = false
    @State private var endTime = Date()
    @State private var location = ""
    @State private var forBoth = true
    @State private var personId: Int?
    @State private var needsRide = false
    @State private var repeatMonthly = false
    @State private var notes = ""
    @State private var errorText: String?
    @State private var confirmCancel = false
    /// Editing a monthly series: ask "just this date or every month?" before saving.
    @State private var askSaveScope = false
    @State private var initial = ""

    private var isSeries: Bool { editing?.repeatsMonthly == true }
    private var snapshot: String {
        "\(title)|\(date)|\(startTime)|\(hasEnd)|\(endTime)|\(location)|\(forBoth)|\(String(describing: personId))|\(needsRide)|\(repeatMonthly)|\(notes)"
    }
    private var canSave: Bool { AppointmentRules.canSave(title: title, forBoth: forBoth, personId: personId) }

    var body: some View {
        NavigationStack {
            Form {
                if isSeries {
                    Section {
                        Label("This repeats every month. You'll choose: just this date, or every month.", systemImage: "repeat")
                            .fhFont(.base, weight: .bold)
                    }
                }
                Section {
                    FieldLabel(title: "Title") { TextField("", text: $title).fhField() }
                    DatePicker("Date", selection: $date, displayedComponents: .date)
                    DatePicker("Start time", selection: $startTime, displayedComponents: .hourAndMinute)
                    Toggle("Has an end time", isOn: $hasEnd)
                    if hasEnd {
                        DatePicker("End time", selection: $endTime, displayedComponents: .hourAndMinute)
                    }
                    FieldLabel(title: "Location", optional: true) { TextField("", text: $location).fhField() }
                }
                Section("Who it's for") {
                    Toggle("Everyone", isOn: $forBoth).tint(FH.brand)
                    if !forBoth {
                        Picker("Person", selection: $personId) {
                            Text("Choose…").tag(Int?.none)
                            ForEach(people) { person in
                                Text(person.name).tag(Int?.some(person.id))
                            }
                        }
                        if personId == nil {
                            Text("Choose who it's for, or switch on Everyone.").foregroundStyle(FH.inkSoft)
                        }
                    }
                }
                Section {
                    Toggle(isOn: $needsRide) { Label("Needs a ride", systemImage: "car.fill") }.tint(FH.brand)
                    Toggle(isOn: $repeatMonthly) { Label("Repeats monthly", systemImage: "repeat") }.tint(FH.brand)
                    FieldLabel(title: "Notes", optional: true) {
                        TextField("", text: $notes, axis: .vertical).fhField()
                    }
                }
                if editing != nil {
                    Section {
                        Button("Cancel this appointment", role: .destructive) {
                            confirmCancel = true
                        }
                    }
                }
                if let errorText { InlineError(text: errorText) }
            }
            .fhFont(.base)
            .scrollContentBackground(.hidden)
            .groundBackground()
            .navigationTitle(editing == nil ? "New appointment" : "Edit appointment")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(editing == nil ? "Save" : "Update") { requestSave() }
                        .disabled(!canSave)
                }
            }
            .formSheetGuard(hasChanges: snapshot != initial,
                            saveTitle: editing == nil ? "Save appointment" : "Save changes", canSave: canSave) {
                requestSave()
            }
            .onAppear { populate(); initial = snapshot }
            .confirmationDialog("Save changes for…", isPresented: $askSaveScope, titleVisibility: .visible) {
                Button("Just this date") { Task { await save(justThisDate: true) } }
                Button("Every month") { Task { await save(justThisDate: false) } }
                Button("Keep editing", role: .cancel) {}
            } message: {
                Text("This appointment repeats every month.")
            }
            .confirmationDialog("Cancel this appointment?", isPresented: $confirmCancel, titleVisibility: .visible) {
                if isSeries {
                    Button("Just this date", role: .destructive) { Task { await cancelAppointment(justThisDate: true) } }
                    Button("Every month", role: .destructive) { Task { await cancelAppointment(justThisDate: false) } }
                } else {
                    Button("Cancel appointment", role: .destructive) { Task { await cancelAppointment(justThisDate: false) } }
                }
                Button("Keep it", role: .cancel) {}
            } message: {
                if isSeries { Text("It repeats every month. Cancel just this date, or every month?") }
            }
        }
    }

    private func populate() {
        guard let occurrence = editing else { return }
        title = occurrence.title
        location = occurrence.location ?? ""
        forBoth = occurrence.forBoth
        personId = occurrence.personId
        needsRide = occurrence.needsRide
        repeatMonthly = occurrence.repeatsMonthly
        notes = occurrence.notes ?? ""
        // Parse the naive wall-clock string into local pickers (same convention back out).
        if let parsed = parseNaive(occurrence.start) {
            date = parsed
            startTime = parsed
        }
        if let end = occurrence.end, let parsed = parseNaive(end) {
            hasEnd = true
            endTime = parsed
        }
    }

    private func parseNaive(_ iso: String) -> Date? {
        let parts = iso.split(separator: "T")
        guard parts.count == 2 else { return nil }
        let d = parts[0].split(separator: "-").compactMap { Int($0) }
        let t = parts[1].split(separator: ":").compactMap { Int($0) }
        guard d.count == 3, t.count >= 2 else { return nil }
        var comps = DateComponents()
        comps.year = d[0]; comps.month = d[1]; comps.day = d[2]
        comps.hour = t[0]; comps.minute = t[1]
        return Calendar.current.date(from: comps)
    }

    private func combined(_ day: Date, _ time: Date) -> String {
        let calendar = Calendar.current
        let d = calendar.dateComponents([.year, .month, .day], from: day)
        let t = calendar.dateComponents([.hour, .minute], from: time)
        return String(format: "%04d-%02d-%02dT%02d:%02d:00", d.year!, d.month!, d.day!, t.hour!, t.minute!)
    }

    private func requestSave() {
        if isSeries { askSaveScope = true } else { Task { await save(justThisDate: false) } }
    }

    private func save(justThisDate: Bool) async {
        do {
            // A monthly series keeps its first date; only the edited time and fields change.
            // Just this date: that date leaves the series as a one-off on the edited day.
            let repeats = repeatMonthly && !justThisDate
            let day = AppointmentRules.anchorDay(seriesStart: editing?.seriesStart.flatMap(parseNaive),
                                                 keepsRepeating: isSeries && repeats, edited: date)
            let startISO = combined(day, startTime)
            let recurDay = Calendar.current.component(.day, from: date)
            let body = AppointmentIn(
                title: title,
                start: startISO,
                end: hasEnd ? combined(day, endTime) : nil,
                location: location.isEmpty ? nil : location,
                personId: forBoth ? nil : personId,
                forBoth: forBoth,
                needsRide: needsRide,
                notes: notes.isEmpty ? nil : notes,
                recurrence: repeats ? "monthly" : "none",
                recurDay: repeats ? recurDay : nil
            )
            if let editing, justThisDate {
                let _: Occurrence = try await APIClient.shared.put(
                    AppointmentRules.occurrencePath(appointmentId: editing.appointmentId, start: editing.start), body)
                banners.confirm("This date changed")
            } else if let editing {
                let _: OkOut = try await APIClient.shared.put("/api/appointments/\(editing.appointmentId)", body)
                banners.confirm("Appointment updated")
            } else {
                let _: Occurrence = try await APIClient.shared.post("/api/appointments", body)
                banners.confirm("Appointment added")
            }
            await onSaved()
            dismiss()
        } catch {
            errorText = "Couldn't save the appointment. \(ErrorCopy.message(for: error))"
        }
    }

    private func cancelAppointment(justThisDate: Bool) async {
        guard let editing else { return }
        do {
            let path = justThisDate
                ? AppointmentRules.occurrencePath(appointmentId: editing.appointmentId, start: editing.start) + "/cancel"
                : "/api/appointments/\(editing.appointmentId)/cancel"
            let _: OkOut = try await APIClient.shared.post(path)
            banners.confirm(justThisDate ? "This date canceled" : isSeries ? "Every month canceled" : "Appointment canceled")
            await onSaved()
            dismiss()
        } catch {
            errorText = ErrorCopy.message(for: error)
        }
    }
}

/// Pure rules for the rides card (unit-tested; same as Schedule.tsx).
enum RideRules {
    /// Rides that still need a driver first, then the rest; each in time order.
    static func sorted(_ rides: [Occurrence]) -> [Occurrence] {
        rides.sorted { ($0.driverName == nil ? 0 : 1, $0.start) < ($1.driverName == nil ? 0 : 1, $1.start) }
    }

    /// A ride already under way or over can't be claimed or released.
    static func canClaim(_ ride: Occurrence, now: Date) -> Bool { ride.start >= Format.isoDateTime(now) }
}

/// Pure rules for the appointment form (unit-tested).
enum AppointmentRules {
    /// A title is required, and a person unless it is for everyone.
    static func canSave(title: String, forBoth: Bool, personId: Int?) -> Bool {
        !title.trimmingCharacters(in: .whitespaces).isEmpty && (forBoth || personId != nil)
    }

    /// The date to send as `start`: a monthly series that stays monthly keeps its first date
    /// (sending the opened occurrence would restart the series there); otherwise the edited date.
    static func anchorDay(seriesStart: Date?, keepsRepeating: Bool, edited: Date) -> Date {
        keepsRepeating ? (seriesStart ?? edited) : edited
    }

    /// One date of a monthly series, by the occurrence's own (naive ISO) start date.
    static func occurrencePath(appointmentId: Int, start: String) -> String {
        "/api/appointments/\(appointmentId)/occurrences/\(start.prefix(10))"
    }
}
