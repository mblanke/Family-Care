import SwiftUI

/// Printable PDF of one wound's record for the wound-care team, in the style of BpReport.
enum WoundReport {
    @MainActor
    static func makePDF(personName: String, wound: Wound, entries: [WoundEntry], photos: [Int: UIImage]) -> URL? {
        let content = WoundReportPage(personName: personName, wound: wound,
                                      entries: entries.sorted { $0.recordedAt < $1.recordedAt }, photos: photos)
            .frame(width: 612)   // US Letter width in points
        let renderer = ImageRenderer(content: content)
        renderer.proposedSize = ProposedViewSize(width: 612, height: nil)

        let url = FileManager.default.temporaryDirectory.appendingPathComponent("Wound-record-\(wound.id).pdf")
        var succeeded = false
        renderer.render { size, draw in
            var box = CGRect(origin: .zero, size: CGSize(width: 612, height: max(size.height, 792)))
            guard let pdf = CGContext(url as CFURL, mediaBox: &box, nil) else { return }
            pdf.beginPDFPage(nil)
            // Flip: ImageRenderer draws in a top-left origin space.
            pdf.translateBy(x: 0, y: box.height)
            pdf.scaleBy(x: 1, y: -1)
            pdf.translateBy(x: 0, y: box.height - size.height)
            draw(pdf)
            pdf.endPDFPage()
            pdf.closePDF()
            succeeded = true
        }
        return succeeded ? url : nil
    }
}

private struct WoundReportPage: View {
    var personName: String
    var wound: Wound
    var entries: [WoundEntry]     // oldest first
    var photos: [Int: UIImage]

    private var shots: [(id: Int, date: String, image: UIImage)] {
        entries.flatMap { entry in
            entry.photos.compactMap { photo in
                photos[photo.id].map { (photo.id, String(entry.recordedAt.prefix(10)), $0) }
            }
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Wound record — \(personName)").font(.system(size: 22, weight: .bold))
            Text(WoundFormat.title(wound)).font(.system(size: 15, weight: .semibold))
            if let first = wound.firstNoticed { Text("First noticed: \(first)").font(.system(size: 13)) }
            if let cause = wound.cause { Text("Cause: \(cause)").font(.system(size: 13)) }
            if let plan = wound.carePlan { Text("Care plan: \(plan)").font(.system(size: 13)) }
            Text("Status: \(wound.status)").font(.system(size: 13))

            Divider()

            ForEach(entries) { entry in
                VStack(alignment: .leading, spacing: 2) {
                    Text(Format.dayAndTime(entry.recordedAt) + (entry.source == "clinic" ? " · clinic visit" : ""))
                        .font(.system(size: 13, weight: .bold))
                    Text(WoundFormat.summary(entry)).font(.system(size: 12))
                    if !entry.flags.reasons.isEmpty {
                        Text("Warning signs ticked: " + entry.flags.reasons.joined(separator: "; "))
                            .font(.system(size: 12, weight: .semibold))
                    }
                    if let said = entry.clinicianNote { Text("Clinician: \(said)").font(.system(size: 12)) }
                    if let note = entry.note { Text("Note: \(note)").font(.system(size: 12)) }
                }
            }
            if entries.isEmpty { Text("No entries yet.").font(.system(size: 13)) }

            if !shots.isEmpty {
                Divider()
                Text("Photos").font(.system(size: 14, weight: .bold))
                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
                    ForEach(shots, id: \.id) { shot in
                        VStack(alignment: .leading, spacing: 2) {
                            Image(uiImage: shot.image).resizable().scaledToFit()
                            Text(shot.date).font(.system(size: 10))
                        }
                    }
                }
            }

            Divider()
            Text("A personal record kept by family — not a clinical assessment and not medical advice.")
                .font(.system(size: 11))
                .foregroundStyle(.secondary)
        }
        .padding(36)
        .background(Color.white)
        .foregroundStyle(Color.black)
    }
}
