import SwiftUI
import PhotosUI

/// One wound observation: photos taken the same way each time, measurements, what was seen,
/// and a tick-list of warning signs. Nothing here is interpreted by the app.
struct WoundEntryForm: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(AppSession.self) private var session
    @Environment(BannerCenter.self) private var banners
    var wound: Wound
    /// Who to offer to call if warning signs are ticked.
    var contacts: [Contact] = []
    var onSaved: (WoundEntry) async -> Void

    /// Everything typed or switched, kept as a draft until saved or discarded (photos are not kept).
    struct Draft: Codable, Equatable {
        var length = "", width = "", depth = ""
        var tissue = "", amount = "", colour = ""
        var odour = false, redness = false, rednessCm = ""
        var warmth = false, swelling = false, maceration = false
        var offloading = ""            // "" not recorded | yes | no
        var pain = "", temp = "", glucose = "", dressing = ""
        var ticked: Set<String> = []
        var clinic = false
        var clinicianNote = "", note = ""
    }

    @State private var draft = Draft()
    @State private var signs: [WoundSign] = []
    @State private var signsFailed = false
    @State private var closeup: UIImage?
    @State private var context: UIImage?
    @State private var cameraFor: String?          // "closeup" | "context"
    @State private var pickFor = "closeup"
    @State private var photoItem: PhotosPickerItem?
    @State private var busy = false
    @State private var errorText: String?
    /// The field that failed validation; shown inline and focused.
    @State private var invalidField: String?
    @FocusState private var focused: String?
    @State private var showSize = true
    @State private var showSeen = true
    @State private var showOther = false
    /// Set after saving an entry with warning signs ticked: the warning covers the screen.
    @State private var flagged: WoundFlags?

    private var draftKey: String { Drafts.key("wound", user: session.user?.id, record: wound.id) }
    private var hasChanges: Bool { draft != Draft() || closeup != nil || context != nil }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    ForEach(Array(WoundFormat.photoSteps.enumerated()), id: \.offset) { index, step in
                        Text("\(index + 1). \(step)").fhFont(.small)
                    }
                    photoRow("Close-up photo", kind: "closeup", image: closeup)
                    photoRow("Wider photo (where on the foot)", kind: "context", image: context)
                } header: {
                    Text("1. Photos — same way every time")
                }

                Section {
                    DisclosureGroup("2. Size", isExpanded: $showSize) {
                        numberField("Length (cm) — longest, heel-to-toe", key: "length", text: $draft.length)
                        numberField("Width (cm) — widest, across", key: "width", text: $draft.width)
                    }
                }

                Section {
                    DisclosureGroup("3. What you see", isExpanded: $showSeen) {
                        picker("Wound bed looks", selection: $draft.tissue, options: WoundFormat.tissue)
                        picker("Drainage amount", selection: $draft.amount, options: WoundFormat.amount)
                        picker("Drainage colour", selection: $draft.colour, options: WoundFormat.colour)
                        Toggle("Odour", isOn: $draft.odour)
                        Toggle("Redness around it", isOn: $draft.redness)
                        if draft.redness {
                            numberField("How far from the edge (cm)", key: "rednessCm", text: $draft.rednessCm)
                        }
                        Toggle("Warm to touch", isOn: $draft.warmth)
                        Toggle("Swelling", isOn: $draft.swelling)
                        Toggle("White, soggy skin", isOn: $draft.maceration)
                    }
                } footer: {
                    Text("A switch left off means \"not checked\", not \"no\". Switch it on only for what you saw.")
                }

                Section {
                    ForEach(signs) { sign in
                        Toggle(sign.label, isOn: Binding(
                            get: { draft.ticked.contains(sign.key) },
                            set: { on in if on { draft.ticked.insert(sign.key) } else { draft.ticked.remove(sign.key) } }
                        ))
                    }
                    if signsFailed {
                        InlineError(text: "The warning-sign list didn't load.")
                        Button("Try again") { Task { await loadSigns() } }
                            .fhFont(.base, weight: .bold)
                            .frame(minHeight: 44)
                    }
                } header: {
                    Text("4. Warning signs — tick any you see")
                } footer: {
                    Text("Leave a sign off if you didn't see it. Off means \"not ticked\", not \"checked and absent\".")
                }

                Section {
                    DisclosureGroup("5. Other (optional)", isExpanded: $showOther) {
                        numberField("Pain 0–10", key: "pain", text: $draft.pain, decimal: false)
                        numberField("Temperature (°C)", key: "temp", text: $draft.temp)
                        numberField("Blood glucose (mmol/L)", key: "glucose", text: $draft.glucose)
                        FieldLabel(title: "Dressing applied", optional: true) {
                            TextField("", text: $draft.dressing).fhField()
                        }
                        picker("Offloading boot/shoe worn as prescribed", selection: $draft.offloading,
                               options: [("yes", "Yes"), ("no", "No")])
                    }
                }

                Section {
                    Toggle("This entry records a clinic or nurse visit", isOn: $draft.clinic)
                    if draft.clinic {
                        numberField("Depth (cm) — as measured by the clinician", key: "depth", text: $draft.depth)
                        FieldLabel(title: "What the clinician said", optional: true) {
                            TextField("", text: $draft.clinicianNote, axis: .vertical).lineLimit(2...5).fhField()
                        }
                    }
                    FieldLabel(title: "Notes", optional: true) {
                        TextField("", text: $draft.note, axis: .vertical).lineLimit(2...5).fhField()
                    }
                }

                if let errorText {
                    InlineError(text: errorText)
                }
            }
            .fhFont(.base)
            .scrollContentBackground(.hidden)
            .groundBackground()
            .navigationTitle("New entry")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(busy ? "Saving…" : "Save") { Task { await save() } }.disabled(busy)
                }
            }
            .formSheetGuard(hasChanges: hasChanges, saveTitle: busy ? "Saving…" : "Save entry", canSave: !busy,
                            onDiscard: { Drafts.clear(key: draftKey) }) {
                Task { await save() }
            }
            .fullScreenCover(isPresented: Binding(get: { cameraFor != nil }, set: { if !$0 { cameraFor = nil } })) {
                let kind = cameraFor ?? "closeup"
                CameraPicker { image in set(image, for: kind) }.ignoresSafeArea()
            }
            // Warning signs ticked: cover the screen before the form goes away, so it can't be missed.
            .fullScreenCover(isPresented: Binding(get: { flagged != nil }, set: { if !$0 { flagged = nil } }),
                             onDismiss: { dismiss() }) {
                if let flagged {
                    ScrollView {
                        WoundWarningCard(flags: flagged, contacts: contacts) { self.flagged = nil }
                            .padding(16)
                    }
                    .groundBackground()
                }
            }
            .sensoryFeedback(.warning, trigger: flagged != nil) { _, new in new }
            .task {
                if let saved = Drafts.load(Draft.self, key: draftKey) { draft = saved }
                await loadSigns()
            }
            .onChange(of: draft) { Drafts.save(draft, key: draftKey) }
            .onChange(of: photoItem) {
                guard let item = photoItem else { return }
                let kind = pickFor
                photoItem = nil
                Task {
                    if let data = try? await item.loadTransferable(type: Data.self), let image = UIImage(data: data) {
                        set(image, for: kind)
                    }
                }
            }
        }
    }

    private func loadSigns() async {
        do {
            let list: [WoundSign] = try await APIClient.shared.get("/api/wounds/signs")
            signs = list
            signsFailed = false
        } catch {
            signsFailed = true
        }
    }

    private func set(_ image: UIImage, for kind: String) {
        if kind == "context" { context = image } else { closeup = image }
    }

    private func photoRow(_ title: String, kind: String, image: UIImage?) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).fhFont(.base, weight: .semibold)
            if let image {
                Image(uiImage: image).resizable().scaledToFit().frame(maxHeight: 160)
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                    .accessibilityLabel("\(title), chosen")
            }
            HStack(spacing: 10) {
                if UIImagePickerController.isSourceTypeAvailable(.camera) {
                    Button { cameraFor = kind } label: { Label("Camera", systemImage: "camera") }
                        .buttonStyle(.bordered)
                }
                PhotosPicker(selection: Binding(get: { photoItem }, set: { pickFor = kind; photoItem = $0 }),
                             matching: .images) {
                    Label("Choose photo", systemImage: "photo")
                }
                .buttonStyle(.bordered)
            }
        }
    }

    private func numberField(_ title: String, key: String, text: Binding<String>, decimal: Bool = true) -> some View {
        FieldLabel(title: title, optional: true) {
            TextField("", text: text)
                .keyboardType(decimal ? .decimalPad : .numberPad)
                .focused($focused, equals: key)
                .fhField()
                .accessibilityLabel(title)
            if invalidField == key {
                InlineError(text: "Type a number, like 2.5.")
            }
        }
    }

    private func picker(_ title: String, selection: Binding<String>,
                        options: [(value: String, label: String)]) -> some View {
        Picker(title, selection: selection) {
            Text("Not recorded").tag("")
            ForEach(options, id: \.value) { Text($0.label).tag($0.value) }
        }
    }

    private func text(_ value: String) -> String? {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    private func save() async {
        let d = draft
        let numeric: [(key: String, value: String)] = [
            ("length", d.length), ("width", d.width), ("depth", d.depth), ("rednessCm", d.rednessCm),
            ("pain", d.pain), ("temp", d.temp), ("glucose", d.glucose)]
        if let bad = numeric.first(where: { !WoundFormat.isBlankOrNumber($0.value) }) {
            // Open the group holding the field, then point at it.
            if ["length", "width"].contains(bad.key) { showSize = true }
            if bad.key == "rednessCm" { showSeen = true }
            if ["pain", "temp", "glucose"].contains(bad.key) { showOther = true }
            invalidField = bad.key
            focused = bad.key
            errorText = nil
            AccessibilityNotification.Announcement("That needs a number. Check the highlighted field.").post()
            return
        }
        invalidField = nil
        busy = true
        errorText = nil
        defer { busy = false }
        let body = WoundEntryIn(
            recordedAt: Format.isoDateTime(Date()),
            source: d.clinic ? "clinic" : "caregiver",
            lengthCm: WoundFormat.number(d.length), widthCm: WoundFormat.number(d.width),
            depthCm: d.clinic ? WoundFormat.number(d.depth) : nil,
            tissue: text(d.tissue), drainageAmount: text(d.amount), drainageColour: text(d.colour),
            // A switch left off means "not recorded", never "no": only switching it on is a statement.
            odour: d.odour ? true : nil, redness: d.redness ? true : nil,
            rednessCm: d.redness ? WoundFormat.number(d.rednessCm) : nil,
            warmth: d.warmth ? true : nil, swelling: d.swelling ? true : nil, maceration: d.maceration ? true : nil,
            pain: WoundFormat.number(d.pain).map { Int($0.rounded()) },
            tempC: WoundFormat.number(d.temp), glucoseMmol: WoundFormat.number(d.glucose),
            dressing: text(d.dressing), offloadingWorn: WoundFormat.yesNo(d.offloading),
            signs: signs.map(\.key).filter(d.ticked.contains),
            clinicianNote: d.clinic ? text(d.clinicianNote) : nil, note: text(d.note))
        do {
            let saved: WoundEntry = try await APIClient.shared.post("/api/wounds/\(wound.id)/entries", body)
            Drafts.clear(key: draftKey)
            // The entry is saved even if a photo fails; say so rather than losing the observation.
            var photoFailed = false
            for (kind, image) in [("closeup", closeup), ("context", context)] {
                guard let image, let data = WoundFormat.uploadData(image) else { continue }
                do {
                    let _: WoundPhotoRef = try await APIClient.shared.upload(
                        "/api/wounds/entries/\(saved.id)/photos",
                        query: [URLQueryItem(name: "kind", value: kind)],
                        imageData: data, filename: "wound.jpg")
                } catch {
                    photoFailed = true
                }
            }
            if photoFailed {
                banners.error("Entry saved, but a photo did not upload.")
            }
            await onSaved(saved)
            if saved.flags.level != "none" {
                // No green banner or success haptic: the warning takes over the screen instead.
                AccessibilityNotification.Announcement(
                    "Entry saved. Warning signs ticked. " + (saved.flags.message ?? "")).post()
                flagged = saved.flags
            } else {
                if !photoFailed { banners.confirm("Entry saved") }
                dismiss()
            }
        } catch {
            errorText = "Couldn't save the entry. \(ErrorCopy.message(for: error))"
        }
    }
}
