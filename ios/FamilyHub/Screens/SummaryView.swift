import SwiftUI

/// One page about one person to show hospital or care staff: who they are, what they
/// take, recent changes, recent readings and falls, and who to call. Facts as recorded;
/// the app never interprets them.
struct SummaryView: View {
    @Environment(AppSession.self) private var session
    @Environment(PeopleStore.self) private var people
    @State private var summary: Summary?
    @State private var pdfURL: URL?
    @State private var loadFailed = false
    @State private var showProfile = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                PersonPicker(store: people)

                if let summary {
                    SummaryContent(summary: summary, style: .screen)

                    if let pdfURL {
                        ShareLink(item: pdfURL) {
                            Label("Print / Share PDF", systemImage: "printer")
                                .fhFont(.base, weight: .semibold)
                                .foregroundStyle(.white)
                                .frame(maxWidth: .infinity, minHeight: FH.minTouch)
                                .background(FH.brand, in: RoundedRectangle(cornerRadius: 14))
                        }
                    }
                    if session.canEditSchedule {
                        Button {
                            showProfile = true
                        } label: {
                            Label("Edit allergies, conditions, mobility", systemImage: "square.and.pencil")
                                .fhFont(.base, weight: .semibold)
                                .foregroundStyle(FH.ink)
                                .frame(maxWidth: .infinity, minHeight: FH.minTouch)
                                .background(FH.secondary, in: RoundedRectangle(cornerRadius: 14))
                        }
                        .buttonStyle(.plain)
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
        .task { await people.load(); await load() }
        .refreshable { await load() }
        .onChange(of: people.selected?.id) { summary = nil; pdfURL = nil; Task { await load() } }
        .sheet(isPresented: $showProfile) {
            ProfileSheet(person: summary?.person) {
                await people.load(force: true)
                await load()
            }
        }
    }

    private func load() async {
        guard let person = people.selected else { return }
        do {
            let data: Summary = try await APIClient.shared.get("/api/people/\(person.id)/summary")
            guard person.id == people.selected?.id else { return }
            summary = data
            loadFailed = false
            pdfURL = SummaryReport.makePDF(summary: data)
        } catch {
            loadFailed = summary == nil
        }
    }
}

/// The summary body, shared by the screen (large, scaled text) and the PDF (fixed print sizes).
struct SummaryContent: View {
    enum Style { case screen, print }
    var summary: Summary
    var style: Style

    var body: some View {
        VStack(alignment: .leading, spacing: style == .screen ? 16 : 12) {
            block("About") {
                line("Name", summary.person.name)
                line("Date of birth", summary.person.dateOfBirth.map { Format.birthDate($0) })
                line("Allergies", summary.person.allergies)
                line("Conditions", summary.person.conditions)
                line("Mobility", summary.person.mobilityNotes)
            }

            if let stay = summary.currentStay {
                block("Current hospital stay") {
                    line("Where", stay.whereLine)
                    line("Admitted", Format.shortDay(stay.admittedOn))
                    line("Reason", stay.reason)
                }
            }

            block("Current medications (\(summary.medications.count))") {
                if summary.medications.isEmpty { empty("None recorded.") }
                ForEach(summary.medications) { med in
                    text("\(med.name) — \(med.dose)", bold: true)
                    text(SummaryText.medDetail(med), muted: true)
                }
            }

            block("Medication changes, last 30 days") {
                if summary.medicationChanges.isEmpty { empty("None recorded.") }
                ForEach(summary.medicationChanges) { change in
                    text("\(Format.shortDay(Format.utcToLocal(change.recordedAt))): \(change.summary)"
                         + (change.reason.map { " (\($0))" } ?? ""))
                }
            }

            block("Recent blood pressure") {
                if let target = summary.bpTarget {
                    text("\(target.doctorLabel)'s target: \(target.sysLow)–\(target.sysHigh) over \(target.diaLow)–\(target.diaHigh)", muted: true)
                }
                if summary.bpReadings.isEmpty { empty("No readings recorded.") }
                ForEach(summary.bpReadings) { reading in
                    text(SummaryText.reading(reading))
                }
            }

            block("Falls, last 90 days (\(summary.falls.count))") {
                if summary.falls.isEmpty { empty("None recorded.") }
                ForEach(summary.falls) { fall in
                    text("\(Format.dayAndTime(CareLog.when(fall))): \(fall.body)")
                }
            }

            if !summary.openQuestions.isEmpty {
                block("Questions from the family") {
                    ForEach(summary.openQuestions) { question in
                        text("• \(question.body)")
                    }
                }
            }

            block("Contacts") {
                if summary.contacts.isEmpty { empty("None recorded.") }
                ForEach(summary.contacts) { contact in
                    text("\(contact.isEmergency ? "🚨 " : "")\(contact.name) (\(ContactRole.meta(contact.role).label)): \(contact.phone)")
                }
            }

            text("Family-kept record as of \(Format.dayAndTime(summary.generatedAt)). Not medical advice.", muted: true)
        }
    }

    // MARK: - Building blocks (screen: cards and scaled text; print: plain and compact)

    @ViewBuilder
    private func block<Content: View>(_ title: String, @ViewBuilder content: () -> Content) -> some View {
        if style == .screen {
            Card {
                Text(title).fhFont(.base, weight: .bold).accessibilityAddTraits(.isHeader)
                content()
            }
        } else {
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.system(size: 14, weight: .bold))
                content()
                Divider()
            }
        }
    }

    @ViewBuilder
    private func text(_ value: String, bold: Bool = false, muted: Bool = false) -> some View {
        if style == .screen {
            Text(value)
                .fhFont(muted ? .small : .base, weight: bold ? .semibold : .regular)
                .foregroundStyle(muted ? FH.mutedInk : FH.ink)
        } else {
            Text(value)
                .font(.system(size: muted ? 11 : 12, weight: bold ? .semibold : .regular))
                .foregroundStyle(muted ? Color.gray : Color.black)
        }
    }

    private func empty(_ value: String) -> some View { text(value, muted: true) }

    @ViewBuilder
    private func line(_ label: String, _ value: String?) -> some View {
        let shown = (value?.isEmpty == false) ? value! : "Not recorded"
        text("\(label): \(shown)", muted: value?.isEmpty != false)
    }
}

/// Pure text helpers for the summary (unit-tested).
enum SummaryText {
    private static let slotLabels = ["morning": "Morning", "noon": "Noon", "evening": "Evening", "bedtime": "Bedtime"]

    /// "Morning · for blood pressure · Dr. Lee · as needed"
    static func medDetail(_ med: Med) -> String {
        var parts = [slotLabels[med.slot] ?? med.slot.capitalized]
        if let purpose = med.purpose, !purpose.isEmpty { parts.append(purpose) }
        if let prescriber = med.prescriber, !prescriber.isEmpty { parts.append(prescriber) }
        if med.prn { parts.append("as needed") }
        return parts.joined(separator: " · ")
    }

    /// "November 9, 8:05 am: 132/84, pulse 70" — the numbers only, no judgement.
    static func reading(_ reading: Reading, timeZone: TimeZone = .current) -> String {
        var s = "\(Format.dayAndTime(Format.utcToLocal(reading.takenAt, timeZone: timeZone))): \(reading.systolic)/\(reading.diastolic)"
        if let pulse = reading.pulse { s += ", pulse \(pulse)" }
        return s
    }
}

/// Printable version of the summary, built on the device like BpReport.
enum SummaryReport {
    @MainActor
    static func makePDF(summary: Summary) -> URL? {
        let content = VStack(alignment: .leading, spacing: 12) {
            Text("Care summary — \(summary.person.name)").font(.system(size: 22, weight: .bold))
            SummaryContent(summary: summary, style: .print)
        }
        .padding(36)
        .frame(width: 612, alignment: .leading)   // US Letter width in points
        .background(Color.white)
        .foregroundStyle(Color.black)
        .environment(\.colorScheme, .light)

        let renderer = ImageRenderer(content: content)
        renderer.proposedSize = ProposedViewSize(width: 612, height: nil)
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent("Care-summary-\(Format.fileSafe(summary.person.name)).pdf")
        var succeeded = false
        renderer.render { size, draw in
            var box = CGRect(origin: .zero, size: CGSize(width: 612, height: max(size.height, 792)))
            guard let pdf = CGContext(url as CFURL, mediaBox: &box, nil) else { return }
            pdf.beginPDFPage(nil)
            // ImageRenderer already draws upright in PDF space (origin bottom-left);
            // only shift the content to the top of the page when it is shorter than a sheet.
            pdf.translateBy(x: 0, y: box.height - size.height)
            draw(pdf)
            pdf.endPDFPage()
            pdf.closePDF()
            succeeded = true
        }
        return succeeded ? url : nil
    }
}

struct ProfileSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(BannerCenter.self) private var banners
    var person: Person?
    var onSaved: () async -> Void

    @State private var hasBirthDate = false
    @State private var birthDate = Date()
    @State private var allergies = ""
    @State private var conditions = ""
    @State private var mobility = ""
    @State private var errorText: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Toggle("Date of birth", isOn: $hasBirthDate)
                    if hasBirthDate {
                        DatePicker("Born", selection: $birthDate, in: ...Date(), displayedComponents: .date)
                    }
                }
                Section("Allergies") {
                    TextField("e.g. penicillin", text: $allergies, axis: .vertical).lineLimit(1...5)
                }
                Section("Conditions") {
                    TextField("As the doctor named them", text: $conditions, axis: .vertical).lineLimit(1...6)
                }
                Section("Mobility") {
                    TextField("e.g. uses a walker, hearing aid in left ear", text: $mobility, axis: .vertical).lineLimit(1...5)
                }
                if let errorText {
                    Text(errorText).foregroundStyle(FH.danger)
                }
            }
            .fhFont(.base)
            .navigationTitle(person?.name ?? "Details")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { Task { await save() } }.disabled(person == nil)
                }
            }
            .onAppear {
                guard let person else { return }
                allergies = person.allergies ?? ""
                conditions = person.conditions ?? ""
                mobility = person.mobilityNotes ?? ""
                if let dob = person.dateOfBirth, let date = Format.date(fromDay: dob) {
                    hasBirthDate = true
                    birthDate = date
                }
            }
        }
    }

    private func save() async {
        guard let person else { return }
        // The server replaces the whole profile; an empty field clears it.
        let body = ProfileIn(dateOfBirth: hasBirthDate ? Format.isoDate(birthDate) : nil,
                             allergies: allergies, conditions: conditions, mobilityNotes: mobility)
        do {
            let _: Person = try await APIClient.shared.put("/api/people/\(person.id)/profile", body)
            banners.confirm("Details saved")
            await onSaved()
            dismiss()
        } catch {
            errorText = error.localizedDescription
        }
    }
}
