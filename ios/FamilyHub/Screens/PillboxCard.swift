import SwiftUI

/// "Taken today": one big tap target per time slot, listing the pills in it. Mirrors the web
/// pillbox (POST/DELETE /api/people/{id}/med-admin). Un-marking asks first, so a repeat tap
/// never silently undoes a dose.
struct PillboxCard: View {
    @Environment(BannerCenter.self) private var banners
    var person: Person
    /// "you" or the person's name, for the banner.
    var who: String

    @State private var day: MedDay?
    @State private var meds: [Med] = []
    @State private var loadFailed = false
    @State private var pendingUnmark: String?

    static let slots: [(key: String, label: String, icon: String)] = [
        ("morning", "Morning", "sun.max.fill"),
        ("noon", "Noon", "clock.fill"),
        ("evening", "Evening", "moon.fill"),
        ("bedtime", "Bedtime", "bed.double.fill"),
    ]

    /// The earliest pack-pickup date across active medications, if any is set.
    static func nextPickup(_ meds: [Med]) -> String? {
        meds.filter(\.active).compactMap(\.packPickup).filter { !$0.isEmpty }.min()
    }

    private var due: [MedDay.Slot] { day?.slots.filter(\.due) ?? [] }

    var body: some View {
        Group {
            if loadFailed {
                Card(title: "Taken today", icon: "pills.fill", tint: .med) {
                    InlineError(text: "Couldn't load the pillbox.")
                    BigButton(title: "Try again", icon: "arrow.clockwise", variant: .secondary, fullWidth: false) {
                        Task { await load() }
                    }
                }
            } else if day != nil && !due.isEmpty {
                Card(title: "Taken today", icon: "pills.fill", tint: .med) {
                    ForEach(due, id: \.slot) { slot in
                        slotButton(slot)
                    }
                    if let pickup = Self.nextPickup(meds) {
                        Label("Next pack pickup: \(Format.shortDay(pickup))", systemImage: "bag.fill")
                            .fhFont(.base, weight: .bold)
                            .foregroundStyle(FH.Tint.med.ink)
                    }
                }
            }
        }
        .task(id: person.id) { await load() }
        .confirmationDialog("Mark as not taken?", isPresented: Binding(
            get: { pendingUnmark != nil },
            set: { if !$0 { pendingUnmark = nil } }
        ), titleVisibility: .visible) {
            Button("Mark not taken", role: .destructive) {
                if let slot = pendingUnmark { Task { await unmark(slot) } }
            }
            Button("Keep it marked", role: .cancel) {}
        } message: {
            Text("Only do this if the pills were not taken.")
        }
    }

    private func slotButton(_ slot: MedDay.Slot) -> some View {
        let meta = Self.slots.first { $0.key == slot.slot } ?? (slot.slot, slot.slot.capitalized, "pills.fill")
        let list = meds.filter { $0.active && !$0.prn && $0.slot == slot.slot }
        let names = list.map { "\($0.name) \($0.dose)" }.joined(separator: ", ")
        return Button {
            if slot.taken { pendingUnmark = slot.slot } else { Task { await mark(slot.slot, label: meta.label) } }
        } label: {
            HStack(spacing: 14) {
                Image(systemName: slot.taken ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 34, weight: .bold))
                    .foregroundStyle(slot.taken ? Color.white : FH.ink)
                VStack(alignment: .leading, spacing: 2) {
                    Text(slot.taken ? "\(meta.label): taken" : "\(meta.label): tap when taken")
                        .fhFont(.big, weight: .bold)
                    if !names.isEmpty {
                        Text(names).fhFont(.base)
                    }
                }
                .foregroundStyle(slot.taken ? Color.white : FH.ink)
                .multilineTextAlignment(.leading)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 18)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 64)
            .background {
                if slot.taken {
                    MetalSurface(tone: .confirm, radius: FH.wellRadius)
                } else {
                    ChromeSurface(radius: FH.wellRadius)
                }
            }
        }
        .buttonStyle(PressableStyle())
        .accessibilityLabel("\(meta.label) pills\(names.isEmpty ? "" : ": \(names)")")
        .accessibilityValue(slot.taken ? "Taken" : "Not taken yet")
        .accessibilityHint(slot.taken ? "Asks before marking not taken" : "Marks them taken")
        .accessibilityAddTraits(slot.taken ? [.isSelected] : [])
    }

    private func load() async {
        do {
            async let dayReq: MedDay = APIClient.shared.get("/api/people/\(person.id)/med-admin")
            async let regimenReq: Regimen? = try? APIClient.shared.get("/api/people/\(person.id)/medications")
            day = try await dayReq
            meds = await regimenReq?.regimen ?? []
            loadFailed = false
        } catch {
            loadFailed = true
        }
    }

    private func mark(_ slot: String, label: String) async {
        struct MarkIn: Encodable { var slot: String }
        do {
            day = try await APIClient.shared.post("/api/people/\(person.id)/med-admin", MarkIn(slot: slot))
            banners.confirm("\(label) pills marked taken for \(who)")
        } catch {
            banners.error(ErrorCopy.message(for: error))
        }
    }

    private func unmark(_ slot: String) async {
        do {
            day = try await APIClient.shared.delete("/api/people/\(person.id)/med-admin/\(slot)")
        } catch {
            banners.error(ErrorCopy.message(for: error))
        }
    }
}
