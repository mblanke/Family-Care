import SwiftUI
import PhotosUI

/// One wound observation: photos taken the same way each time, measurements, what was seen,
/// and a tick-list of warning signs. Nothing here is interpreted by the app.
struct WoundEntryForm: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(BannerCenter.self) private var banners
    var wound: Wound
    var onSaved: (WoundEntry) async -> Void

    @State private var signs: [WoundSign] = []
    @State private var signsFailed = false
    @State private var closeup: UIImage?
    @State private var context: UIImage?
    @State private var cameraFor: String?          // "closeup" | "context"
    @State private var pickFor = "closeup"
    @State private var photoItem: PhotosPickerItem?
    @State private var length = ""
    @State private var width = ""
    @State private var depth = ""
    @State private var tissue = ""
    @State private var amount = ""
    @State private var colour = ""
    @State private var odour = false
    @State private var redness = false
    @State private var rednessCm = ""
    @State private var warmth = false
    @State private var swelling = false
    @State private var maceration = false
    @State private var offloading = ""            // "" not recorded | yes | no
    @State private var pain = ""
    @State private var temp = ""
    @State private var glucose = ""
    @State private var dressing = ""
    @State private var ticked: Set<String> = []
    @State private var clinic = false
    @State private var clinicianNote = ""
    @State private var note = ""
    @State private var busy = false
    @State private var errorText: String?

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
                    Text("Photos — same way every time")
                }

                Section {
                    numberField("Length (cm) — longest, heel-to-toe", text: $length)
                    numberField("Width (cm) — widest, across", text: $width)
                } header: {
                    Text("Size")
                }

                Section {
                    picker("Wound bed looks", selection: $tissue, options: WoundFormat.tissue)
                    picker("Drainage amount", selection: $amount, options: WoundFormat.amount)
                    picker("Drainage colour", selection: $colour, options: WoundFormat.colour)
                    Toggle("Odour", isOn: $odour)
                    Toggle("Redness around it", isOn: $redness)
                    if redness { numberField("How far from the edge (cm)", text: $rednessCm) }
                    Toggle("Warm to touch", isOn: $warmth)
                    Toggle("Swelling", isOn: $swelling)
                    Toggle("White, soggy skin", isOn: $maceration)
                } header: {
                    Text("What you see")
                }

                Section {
                    numberField("Pain 0–10", text: $pain, decimal: false)
                    numberField("Temperature (°C)", text: $temp)
                    numberField("Blood glucose (mmol/L)", text: $glucose)
                    TextField("Dressing applied", text: $dressing)
                    picker("Offloading boot/shoe worn as prescribed", selection: $offloading,
                           options: [("yes", "Yes"), ("no", "No")])
                } header: {
                    Text("Other")
                }

                Section {
                    ForEach(signs) { sign in
                        Toggle(sign.label, isOn: Binding(
                            get: { ticked.contains(sign.key) },
                            set: { on in if on { ticked.insert(sign.key) } else { ticked.remove(sign.key) } }
                        ))
                    }
                    if signsFailed {
                        Text("The warning-sign list could not be loaded. Close this form and try again before saving.")
                            .foregroundStyle(FH.danger)
                    }
                } header: {
                    Text("Warning signs — tick any you see")
                }

                Section {
                    Toggle("This entry records a clinic or nurse visit", isOn: $clinic)
                    if clinic {
                        numberField("Depth (cm) — as measured by the clinician", text: $depth)
                        TextField("What the clinician said", text: $clinicianNote, axis: .vertical).lineLimit(2...5)
                    }
                    TextField("Notes", text: $note, axis: .vertical).lineLimit(2...5)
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
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button(busy ? "Saving…" : "Save") { Task { await save() } }.disabled(busy || signs.isEmpty)
                }
            }
            .fullScreenCover(isPresented: Binding(get: { cameraFor != nil }, set: { if !$0 { cameraFor = nil } })) {
                let kind = cameraFor ?? "closeup"
                CameraPicker { image in set(image, for: kind) }.ignoresSafeArea()
            }
            .task {
                do {
                    let list: [WoundSign] = try await APIClient.shared.get("/api/wounds/signs")
                    signs = list
                } catch {
                    signsFailed = true
                }
            }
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

    private func numberField(_ title: String, text: Binding<String>, decimal: Bool = true) -> some View {
        TextField(title, text: text)
            .keyboardType(decimal ? .decimalPad : .numberPad)
            .accessibilityLabel(title)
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
        let numeric: [(String, String)] = [("Length", length), ("Width", width), ("Depth", depth),
                                           ("Redness distance", rednessCm), ("Pain", pain),
                                           ("Temperature", temp), ("Glucose", glucose)]
        if let bad = numeric.first(where: { !WoundFormat.isBlankOrNumber($0.1) }) {
            errorText = "\(bad.0) must be a number."
            return
        }
        busy = true
        errorText = nil
        defer { busy = false }
        let body = WoundEntryIn(
            recordedAt: Format.isoDateTime(Date()),
            source: clinic ? "clinic" : "caregiver",
            lengthCm: WoundFormat.number(length), widthCm: WoundFormat.number(width),
            depthCm: clinic ? WoundFormat.number(depth) : nil,
            tissue: text(tissue), drainageAmount: text(amount), drainageColour: text(colour),
            // A switch left off means "not recorded", never "no": only switching it on is a statement.
            odour: odour ? true : nil, redness: redness ? true : nil,
            rednessCm: redness ? WoundFormat.number(rednessCm) : nil,
            warmth: warmth ? true : nil, swelling: swelling ? true : nil, maceration: maceration ? true : nil,
            pain: WoundFormat.number(pain).map { Int($0.rounded()) },
            tempC: WoundFormat.number(temp), glucoseMmol: WoundFormat.number(glucose),
            dressing: text(dressing), offloadingWorn: WoundFormat.yesNo(offloading),
            signs: signs.map(\.key).filter(ticked.contains),
            clinicianNote: clinic ? text(clinicianNote) : nil, note: text(note))
        do {
            let saved: WoundEntry = try await APIClient.shared.post("/api/wounds/\(wound.id)/entries", body)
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
            } else {
                banners.confirm("Entry saved")
            }
            await onSaved(saved)
            dismiss()
        } catch {
            errorText = error.localizedDescription
        }
    }
}
