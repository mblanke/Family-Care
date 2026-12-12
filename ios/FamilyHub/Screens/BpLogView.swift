import SwiftUI

struct BpLogView: View {
    @Environment(\.fhWide) private var wide
    @Environment(AppSession.self) private var session
    @Environment(BannerCenter.self) private var banners
    @Environment(PeopleStore.self) private var people
    @State private var view: BpView?
    @State private var days = "30"       // 30 | 90 | 0 (all)
    @State private var showPulse = false
    // Start empty: a prefilled 120/80 could be saved by accident as if it were measured.
    @State private var systolic: Int?
    @State private var diastolic: Int?
    @State private var pulse: Int?
    @State private var showTargetForm = false
    @State private var pdfURL: URL?
    @State private var loadFailed = false
    @State private var pendingDelete: Reading?

    private var trendTitle: String {
        days == "0" ? "Trend, all readings" : "Trend, last \(days) days"
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                PersonPicker(store: people)

                SplitColumns {
                    entryCard
                } trailing: {
                    // Half-width column: the range and the pulse switch need a line each.
                    let controls = wide ? AnyLayout(VStackLayout(alignment: .leading, spacing: 12))
                        : AnyLayout(HStackLayout(spacing: 12))
                    controls {
                        SegControl(options: [("30", "30 days"), ("90", "90 days"), ("0", "All")], selection: $days)
                            .accessibilityLabel("Time range")
                        Toggle(isOn: $showPulse) {
                            Text("Show pulse").fhFont(.base, weight: .bold)
                        }
                        .tint(FH.brand)
                        .fixedSize()
                    }

                    if let view {
                        Card(title: trendTitle) {
                            BpChartView(readings: view.readings.reversed(), target: view.target, showPulse: showPulse)
                        }

                        exportRow

                        if session.isAdmin {
                            BigButton(title: view.target == nil ? "Set doctor's target" : "Update doctor's target",
                                      icon: "target", variant: .secondary) {
                                showTargetForm = true
                            }
                        }
                    }
                } tail: {
                    if let view {
                        Card(title: "Recent readings") {
                            if view.readings.isEmpty {
                                Text("No readings in this range.").fhFont(.base).foregroundStyle(FH.inkSoft)
                            }
                            ForEach(view.readings) { reading in
                                readingRow(reading)
                            }
                        }
                    }
                }

                if view == nil && loadFailed {
                    LoadFailedCard { await load() }
                } else if view == nil && !people.loadFailed {
                    ProgressView().frame(maxWidth: .infinity)
                }

                Text("A personal record to share with your doctor or pharmacist. Not medical advice.")
                    .fhFont(.small)
                    .foregroundStyle(FH.inkSoft)
                    .frame(maxWidth: .infinity)
                    .multilineTextAlignment(.center)
            }
            .padding(16)
        }
        .groundBackground()
        .task { await people.load(); await load() }
        .onChange(of: people.selected?.id) { Task { await load() } }
        .task(id: days) { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $showTargetForm) {
            BpTargetSheet(person: people.selected, existing: view?.target) { await load() }
        }
        .confirmationDialog("Delete this reading?", isPresented: Binding(
            get: { pendingDelete != nil },
            set: { if !$0 { pendingDelete = nil } }
        ), titleVisibility: .visible) {
            Button("Delete", role: .destructive) {
                if let reading = pendingDelete { Task { await delete(reading) } }
            }
            Button("Keep it", role: .cancel) {}
        } message: {
            if let reading = pendingDelete {
                Text("\(reading.systolic)/\(reading.diastolic) from \(Format.dayAndTime(reading.takenAt)).")
            }
        }
    }

    private var entryCard: some View {
        Card(title: "New reading", icon: "heart.fill") {
            // Three steppers side by side when they fit (iPad), stacked on iPhone.
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .bottom, spacing: 20) {
                    steppers
                }
                VStack(spacing: 16) {
                    steppers
                }
            }
            .frame(maxWidth: .infinity)
            Text("Tap a number to type it, or hold + or − to move faster. Pulse is optional.")
                .fhFont(.small)
                .foregroundStyle(FH.inkSoft)
            BigButton(title: "Save reading for \(people.saveTarget(people.selected))", icon: "checkmark", variant: .confirm) {
                Task { await save() }
            }
            .disabled(!BpEntry.canSave(systolic: systolic, diastolic: diastolic) || people.selected == nil)
        }
    }

    @ViewBuilder
    private var steppers: some View {
        BigStepper(label: "Top (systolic)", optional: $systolic, range: 60...260, start: 120)
        BigStepper(label: "Bottom (diastolic)", optional: $diastolic, range: 30...180, start: 80)
        BigStepper(label: "Pulse", optional: $pulse, range: 30...220, start: 70)
    }

    @ViewBuilder
    private var exportRow: some View {
        if let pdfURL { PDFShareButton(url: pdfURL) }
    }

    private func readingRow(_ reading: Reading) -> some View {
        Well {
            HStack(alignment: .center, spacing: 14) {
                Chip(text: "\(reading.systolic) / \(reading.diastolic)", display: true)
                if let pulse = reading.pulse {
                    Text("pulse \(pulse)").fhFont(.base).foregroundStyle(FH.inkSoft)
                }
                Spacer(minLength: 0)
                Text(Format.dayAndTime(reading.takenAt))
                    .fhFont(.base)
                    .multilineTextAlignment(.trailing)
                if BpEntry.canDelete(reading, role: session.role, userId: session.user?.id) {
                    IconButton(systemName: "trash", label: "Delete reading \(reading.systolic) over \(reading.diastolic)", size: 52) {
                        pendingDelete = reading
                    }
                }
            }
            if let status = reading.status {
                // Neutral wording only — never colour, never judgment.
                Text("Top \(status.systolic) range · Bottom \(status.diastolic) range")
                    .fhFont(.small)
                    .foregroundStyle(FH.inkSoft)
            }
            if let note = reading.note, !note.isEmpty {
                Text(note).fhFont(.small).foregroundStyle(FH.inkSoft)
            }
        }
    }

    private func load() async {
        guard let person = people.selected else { return }
        if let data: BpView = try? await APIClient.shared.get("/api/people/\(person.id)/bp",
                                                              query: [URLQueryItem(name: "days", value: days)]) {
            view = data
            loadFailed = false
            pdfURL = BpReport.makePDF(person: person, view: data, days: days)
        } else if view == nil {
            loadFailed = true
        }
    }

    private func save() async {
        guard let person = people.selected, let systolic, let diastolic else { return }
        let who = people.saveTarget(person)
        do {
            let saved: Reading = try await APIClient.shared.post("/api/people/\(person.id)/bp",
                                                                 BpIn(systolic: systolic, diastolic: diastolic, pulse: pulse))
            self.systolic = nil
            self.diastolic = nil
            self.pulse = nil
            banners.confirm("Saved \(systolic)/\(diastolic) for \(who)") {
                await delete(saved, announce: "Reading removed")
            }
            await load()
        } catch {
            banners.error("Couldn't save the reading. \(ErrorCopy.message(for: error))")
        }
    }

    private func delete(_ reading: Reading, announce: String = "Reading deleted") async {
        do {
            let _: OkOut = try await APIClient.shared.delete("/api/bp/\(reading.id)")
            banners.confirm(announce)
            await load()
        } catch {
            banners.error(ErrorCopy.message(for: error))
        }
    }
}

/// Pure rules for the new-reading card (unit-tested).
enum BpEntry {
    /// Saving needs both numbers; pulse is optional.
    static func canSave(systolic: Int?, diastolic: Int?) -> Bool { systolic != nil && diastolic != nil }

    /// Parents may only delete readings they logged (the server refuses the rest).
    static func canDelete(_ reading: Reading, role: Role, userId: Int?) -> Bool {
        role != .parent || (reading.recordedBy != nil && reading.recordedBy == userId)
    }
}

// MARK: - Doctor target (admin)

struct BpTargetSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(BannerCenter.self) private var banners
    var person: Person?
    var existing: BpTarget?
    var onSaved: () async -> Void

    @State private var sysLow = 100
    @State private var sysHigh = 130
    @State private var diaLow = 60
    @State private var diaHigh = 80
    @State private var doctorLabel = ""
    @State private var errorText: String?
    @State private var initial = ""

    private var snapshot: String { "\(sysLow)|\(sysHigh)|\(diaLow)|\(diaHigh)|\(doctorLabel)" }
    private var canSave: Bool { !doctorLabel.trimmingCharacters(in: .whitespaces).isEmpty }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Stepper("Top, low end: \(sysLow)", value: $sysLow, in: 50...250)
                    Stepper("Top, high end: \(sysHigh)", value: $sysHigh, in: 50...260)
                    Stepper("Bottom, low end: \(diaLow)", value: $diaLow, in: 30...150)
                    Stepper("Bottom, high end: \(diaHigh)", value: $diaHigh, in: 30...180)
                    FieldLabel(title: "Doctor or clinic that set this target") {
                        TextField("", text: $doctorLabel).fhField()
                    }
                } footer: {
                    Text("Enter the range your doctor gave. Each reading is then marked within, above or below that range. The app never decides what is normal.")
                }
                if let errorText { InlineError(text: errorText) }
            }
            .fhFont(.base)
            .scrollContentBackground(.hidden)
            .groundBackground()
            .navigationTitle("Doctor's target")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { Task { await save() } }
                        .disabled(!canSave)
                }
            }
            .formSheetGuard(hasChanges: snapshot != initial, saveTitle: "Save target", canSave: canSave) {
                Task { await save() }
            }
            .onAppear {
                if let existing {
                    sysLow = existing.sysLow; sysHigh = existing.sysHigh
                    diaLow = existing.diaLow; diaHigh = existing.diaHigh
                    doctorLabel = existing.doctorLabel
                }
                initial = snapshot
            }
        }
    }

    private func save() async {
        guard let person else { return }
        do {
            let body = BpTarget(sysLow: sysLow, sysHigh: sysHigh, diaLow: diaLow, diaHigh: diaHigh,
                                doctorLabel: doctorLabel)
            let _: BpTarget = try await APIClient.shared.put("/api/people/\(person.id)/bp/target", body)
            banners.confirm("Target saved")
            await onSaved()
            dismiss()
        } catch {
            errorText = "Couldn't save the target. \(ErrorCopy.message(for: error))"
        }
    }
}
