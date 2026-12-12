import SwiftUI
import Charts

/// Wound log: dated photos and structured observations for the wound-care team.
/// CLINICAL BOUNDARY: the app records what a person saw. It never grades, scores or reads a
/// photo. The only "call someone" wording comes from warning signs a person ticks, using
/// fixed text from the server (backend/app/services/wound_signs.py).
struct WoundsView: View {
    @Environment(AppSession.self) private var session
    @Environment(BannerCenter.self) private var banners
    @Environment(PeopleStore.self) private var people
    @State private var wounds: [Wound] = []
    @State private var selectedId: Int?
    @State private var entries: [WoundEntry] = []
    @State private var contacts: [Contact] = []
    @State private var warning: WoundFlags?
    @State private var showAddWound = false
    @State private var showAddEntry = false
    @State private var pdfURL: URL?
    @State private var loadFailed = false

    private var isParent: Bool { session.role == .parent }
    private var canWrite: Bool { session.canEditSchedule }
    private var personId: Int? { isParent ? session.user?.personId : people.selected?.id }
    private var wound: Wound? { wounds.first { $0.id == selectedId } }
    private var personContacts: [Contact] { contacts.filter { $0.personId == nil || $0.personId == personId } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text("A record for the wound-care team — the app never judges a wound or reads a photo.")
                    .fhFont(.small, weight: .semibold)
                    .foregroundStyle(FH.inkSoft)

                if !isParent {
                    PersonPicker(store: people)
                } else if personId == nil {
                    Card { Text("No profile is linked to this account yet.").fhFont(.base) }
                }

                if let warning {
                    WoundWarningCard(flags: warning, contacts: personContacts) { self.warning = nil }
                }

                woundChips

                if loadFailed {
                    LoadFailedCard { await loadWounds() }
                } else if wounds.isEmpty && personId != nil {
                    Card { Text("No wounds are being tracked.").fhFont(.base) }
                }

                if let wound {
                    detail(wound)
                }
            }
            .padding(16)
        }
        .groundBackground()
        .task {
            await people.load()
            await loadWounds()
            if let list: [Contact] = try? await APIClient.shared.get("/api/contacts") { contacts = list }
        }
        .onChange(of: people.selected?.id) { warning = nil; Task { await loadWounds() } }
        .onChange(of: selectedId) { Task { await loadEntries() } }
        .refreshable { await loadWounds(); await loadEntries() }
        .sheet(isPresented: $showAddWound) {
            if let personId {
                WoundFormSheet(personId: personId) { created in
                    await loadWounds()
                    selectedId = created.id
                }
            }
        }
        .sheet(isPresented: $showAddEntry) {
            if let wound {
                WoundEntryForm(wound: wound, contacts: personContacts) { saved in
                    warning = saved.flags.level == "none" ? nil : saved.flags
                    await loadEntries()
                }
            }
        }
    }

    private var woundChips: some View {
        VStack(spacing: 8) {
            ForEach(wounds) { item in
                Button {
                    selectedId = item.id
                } label: {
                    Text(WoundFormat.title(item) + (item.status == "healed" ? " (healed)" : ""))
                        .fhFont(.base, weight: selectedId == item.id ? .bold : .regular)
                        .foregroundStyle(selectedId == item.id ? Color.white : FH.ink)
                        .padding(.horizontal, 18)
                        .frame(maxWidth: .infinity, minHeight: FH.minTouch)
                        .background {
                            if selectedId == item.id { MetalSurface(tone: .brand) } else { ChromeSurface() }
                        }
                }
                .buttonStyle(PressableStyle())
                .accessibilityAddTraits(selectedId == item.id ? [.isSelected] : [])
            }
            if canWrite && personId != nil {
                BigButton(title: "Add wound", icon: "plus", variant: .secondary) { showAddWound = true }
            }
        }
    }

    @ViewBuilder
    private func detail(_ wound: Wound) -> some View {
        Columns {
            Card {
                Text(WoundFormat.title(wound)).fhFont(.big, weight: .bold)
                if let first = wound.firstNoticed { Text("First noticed: \(first)").fhFont(.small) }
                if let cause = wound.cause { Text("Cause: \(cause)").fhFont(.small) }
                Text("Care plan: \(wound.carePlan ?? "Not recorded")").fhFont(.base)
                if canWrite {
                    BigButton(title: wound.status == "healed" ? "Reopen" : "Mark healed",
                              icon: wound.status == "healed" ? "arrow.uturn.backward" : "checkmark",
                              variant: .secondary, fullWidth: false) {
                        Task { await setStatus(wound, wound.status == "healed" ? "open" : "healed") }
                    }
                }
            }

            if canWrite {
                BigButton(title: "Add entry", icon: "plus") { showAddEntry = true }
            }

            Card { WoundChartView(entries: entries) }

            if let pair = WoundFormat.comparePair(entries) {
                Card {
                    Text("Previous and latest close-up").fhFont(.base, weight: .bold)
                    HStack(alignment: .top, spacing: 10) {
                        ForEach([pair.previous, pair.latest], id: \.id) { shot in
                            VStack(alignment: .leading, spacing: 4) {
                                WoundPhotoView(photoId: shot.id, label: "Close-up from \(shot.date)")
                                    .aspectRatio(1, contentMode: .fit)
                                Text(shot.date).fhFont(.small).foregroundStyle(FH.inkSoft)
                            }
                        }
                    }
                }
            }

            if let pdfURL { PDFShareButton(url: pdfURL) }
        } trailing: {
            ForEach(entries) { entry in
                entryCard(entry)
            }
            if entries.isEmpty {
                Card { Text("No entries yet.").fhFont(.base) }
            }
        }
    }

    private func entryCard(_ entry: WoundEntry) -> some View {
        Card {
            Text(Format.dayAndTime(entry.recordedAt) + (entry.source == "clinic" ? " · clinic visit" : ""))
                .fhFont(.base, weight: .bold)
            Text(WoundFormat.summary(entry)).fhFont(.small)
            if entry.flags.level != "none" {
                Label("Signs ticked: " + entry.flags.reasons.joined(separator: "; "),
                      systemImage: "exclamationmark.triangle.fill")
                    .fhFont(.small, weight: .bold)
            }
            if let said = entry.clinicianNote { Text("Clinician: \(said)").fhFont(.small) }
            if let note = entry.note { Text("Note: \(note)").fhFont(.small) }
            if !entry.photos.isEmpty {
                HStack(spacing: 8) {
                    ForEach(entry.photos) { photo in
                        WoundPhotoView(photoId: photo.id,
                                       label: "\(photo.kind) photo, \(Format.shortDay(entry.recordedAt))")
                            .frame(width: 96, height: 96)
                    }
                }
            }
        }
    }

    private func loadWounds() async {
        guard let personId else { wounds = []; selectedId = nil; return }
        do {
            let list: [Wound] = try await APIClient.shared.get("/api/people/\(personId)/wounds")
            wounds = list
            loadFailed = false
            if !list.contains(where: { $0.id == selectedId }) { selectedId = list.first?.id }
            if selectedId != nil { await loadEntries() } else { entries = []; pdfURL = nil }
        } catch {
            wounds = []; selectedId = nil; entries = []; pdfURL = nil
            loadFailed = true
        }
    }

    private func loadEntries() async {
        guard let id = selectedId else { entries = []; pdfURL = nil; return }
        guard let detail: WoundDetail = try? await APIClient.shared.get("/api/wounds/\(id)") else { return }
        guard id == selectedId else { return }   // a newer selection won the race
        entries = detail.entries
        let name = isParent ? (session.user?.displayName ?? "") : (people.selected?.name ?? "")
        var photos: [Int: UIImage] = [:]
        for photo in detail.entries.flatMap(\.photos).prefix(12) {
            photos[photo.id] = await WoundPhotoCache.image(photo.id)
        }
        guard id == selectedId else { return }
        pdfURL = WoundReport.makePDF(personName: name, wound: detail.wound, entries: detail.entries, photos: photos)
    }

    private func setStatus(_ wound: Wound, _ status: String) async {
        let body = WoundIn(site: wound.site, laterality: wound.laterality, firstNoticed: wound.firstNoticed,
                           cause: wound.cause, carePlan: wound.carePlan, status: status)
        do {
            let _: Wound = try await APIClient.shared.put("/api/wounds/\(wound.id)", body)
            banners.confirm(status == "healed" ? "Marked healed" : "Reopened")
            await loadWounds()
        } catch {
            banners.error(ErrorCopy.message(for: error))
        }
    }
}

/// Fixed wording for ticked warning signs, with who to call. Stays until dismissed.
struct WoundWarningCard: View {
    var flags: WoundFlags
    var contacts: [Contact]
    var onClose: () -> Void

    private var emergency: Bool { flags.level == "emergency" }
    private var shown: [Contact] { emergency ? contacts.filter(\.isEmergency) : contacts }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(emergency ? "Emergency signs ticked" : "Signs to report today",
                  systemImage: "exclamationmark.triangle.fill")
                .fhFont(.big, weight: .bold)
            if let message = flags.message { Text(message).fhFont(.base, weight: .bold) }
            ForEach(flags.reasons, id: \.self) { reason in
                Text("• \(reason)").fhFont(.base)
            }
            if emergency {
                BigButton(title: "Call 911", icon: "phone.fill", variant: .danger) { call("911") }
            }
            ForEach(shown) { contact in
                BigButton(title: "Call \(contact.name)", icon: "phone.fill", variant: .secondary) { call(contact.phone) }
            }
            Text("A general checklist, not a diagnosis. Your own care team's instructions come first.")
                .fhFont(.small)
                .italic()
            BigButton(title: "I've seen this", icon: "checkmark", variant: .secondary, action: onClose)
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .glass()
        .overlay(RoundedRectangle(cornerRadius: FH.cardRadius, style: .continuous).strokeBorder(FH.ink, lineWidth: 3))
        .accessibilityElement(children: .contain)
    }

    private func call(_ phone: String) {
        let digits = phone.filter { $0.isNumber || $0 == "+" }
        if let url = URL(string: "tel:\(digits)") { UIApplication.shared.open(url) }
    }
}

/// Wound area over time as one neutral line: no bands, no colour coding.
struct WoundChartView: View {
    var entries: [WoundEntry]

    var body: some View {
        let series = WoundFormat.areaSeries(entries)
        VStack(alignment: .leading, spacing: 8) {
            if series.count < 2 {
                Text("The size chart appears once two entries have a length and width.")
                    .fhFont(.base)
                    .foregroundStyle(FH.inkSoft)
            } else {
                Chart {
                    ForEach(Array(series.enumerated()), id: \.offset) { index, point in
                        LineMark(x: .value("Entry", index), y: .value("Area", point.area))
                            .foregroundStyle(FH.ink)
                            .lineStyle(StrokeStyle(lineWidth: 3))
                        PointMark(x: .value("Entry", index), y: .value("Area", point.area))
                            .foregroundStyle(FH.ink)
                    }
                }
                .chartXAxis {
                    AxisMarks(values: .automatic(desiredCount: 4)) { value in
                        AxisGridLine()
                        AxisValueLabel {
                            if let index = value.as(Int.self), index >= 0, index < series.count {
                                Text(Format.shortDay(series[index].recordedAt)).fhFont(.small)
                            }
                        }
                    }
                }
                .frame(height: 220)
                .accessibilityLabel("Wound area over time, oldest entry on the left.")
                Text("Area in cm² (length × width)").fhFont(.small).foregroundStyle(FH.inkSoft)
            }
        }
    }
}

struct WoundFormSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(BannerCenter.self) private var banners
    var personId: Int
    var onSaved: (Wound) async -> Void

    @State private var site = ""
    @State private var laterality = "right"
    @State private var hasDate = false
    @State private var firstNoticed = Date()
    @State private var cause = ""
    @State private var carePlan = ""
    @State private var errorText: String?

    private var canSave: Bool { !site.trimmingCharacters(in: .whitespaces).isEmpty }
    private var hasChanges: Bool { !(site + cause + carePlan).isEmpty || hasDate }

    var body: some View {
        NavigationStack {
            Form {
                FieldLabel(title: "Where is it?") {
                    TextField("e.g. sole, under big toe", text: $site).fhField()
                }
                Picker("Side", selection: $laterality) {
                    Text("Right").tag("right"); Text("Left").tag("left"); Text("Not applicable").tag("na")
                }
                Toggle("First-noticed date known", isOn: $hasDate)
                if hasDate {
                    DatePicker("First noticed", selection: $firstNoticed, in: ...Date(), displayedComponents: .date)
                }
                FieldLabel(title: "Cause", optional: true) { TextField("", text: $cause).fhField() }
                Section {
                    FieldLabel(title: "Care plan from the care team", optional: true) {
                        TextField("Dressing, how often, offloading", text: $carePlan, axis: .vertical)
                            .lineLimit(2...5)
                            .fhField()
                    }
                }
                if let errorText { InlineError(text: errorText) }
            }
            .fhFont(.base)
            .scrollContentBackground(.hidden)
            .groundBackground()
            .navigationTitle("New wound")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { Task { await save() } }.disabled(!canSave)
                }
            }
            .formSheetGuard(hasChanges: hasChanges, saveTitle: "Save wound", canSave: canSave) {
                Task { await save() }
            }
        }
    }

    private func save() async {
        let body = WoundIn(site: site, laterality: laterality,
                           firstNoticed: hasDate ? Format.isoDate(firstNoticed) : nil,
                           cause: cause.isEmpty ? nil : cause, carePlan: carePlan.isEmpty ? nil : carePlan)
        do {
            let created: Wound = try await APIClient.shared.post("/api/people/\(personId)/wounds", body)
            banners.confirm("Wound added")
            await onSaved(created)
            dismiss()
        } catch {
            errorText = "Couldn't save the wound. \(ErrorCopy.message(for: error))"
        }
    }
}
