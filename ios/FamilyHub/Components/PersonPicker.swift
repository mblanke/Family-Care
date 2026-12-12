import SwiftUI

/// Loads /api/people once and holds the person being looked at. One instance is shared
/// by every screen (AppShellView puts it in the environment), and the choice is
/// remembered across launches, so picking Dad or Mom once sticks everywhere.
@Observable
@MainActor
final class PeopleStore {
    static let selectedKey = "fh.selectedPersonId"

    var people: [Person] = []
    var selected: Person? {
        didSet {
            if let id = selected?.id { UserDefaults.standard.set(id, forKey: Self.selectedKey) }
        }
    }
    var loadFailed = false
    /// The signed-in parent's own record: chosen by default and shown as "You".
    var ownPersonId: Int?

    func load(force: Bool = false) async {
        guard people.isEmpty || force else { return }
        do {
            let list: [Person] = try await APIClient.shared.get("/api/people")
            people = list
            loadFailed = false
            let remembered = UserDefaults.standard.integer(forKey: Self.selectedKey)
            selected = Self.pick(from: list, current: selected?.id, remembered: remembered, own: ownPersonId)
        } catch {
            loadFailed = people.isEmpty
        }
    }

    /// Keep the current choice if it still exists, else the parent's own record, else the
    /// remembered one, else the first.
    nonisolated static func pick(from list: [Person], current: Int?, remembered: Int, own: Int? = nil) -> Person? {
        list.first { $0.id == current } ?? list.first { $0.id == own }
            ?? list.first { $0.id == remembered } ?? list.first
    }

    func select(id: Int?) {
        if let person = people.first(where: { $0.id == id }) { selected = person }
    }

    func name(_ id: Int?) -> String {
        people.first { $0.id == id }?.name ?? ""
    }

    /// "you" for the parent's own record, otherwise the name: "Save reading for Mom".
    func saveTarget(_ person: Person?) -> String {
        guard let person else { return "" }
        return person.id == ownPersonId ? "you" : person.name
    }
}

/// Chrome tray of person chips; the chosen one lit in brand metal, the person's
/// colour as a dot beside the name (never colour alone).
struct PersonPicker: View {
    var people: [Person]
    @Binding var selected: Person?
    var ownPersonId: Int?
    var store: PeopleStore?

    init(people: [Person], selected: Binding<Person?>) {
        self.people = people
        self._selected = selected
    }

    @MainActor
    init(store: PeopleStore) {
        self.people = store.people
        self._selected = Binding(get: { store.selected }, set: { store.selected = $0 })
        self.ownPersonId = store.ownPersonId
        self.store = store
    }

    var body: some View {
        if let store, store.loadFailed, people.isEmpty {
            LoadFailedCard { await store.load(force: true) }
        } else {
            chips
        }
    }

    private var chips: some View {
        HStack(spacing: 6) {
            ForEach(people) { person in
                let active = selected?.id == person.id
                Button {
                    selected = person
                } label: {
                    HStack(spacing: 8) {
                        Circle()
                            .fill(active ? Color.white : FH.personColor(person))
                            .overlay(Circle().strokeBorder(FH.personColor(person), lineWidth: 3))
                            .frame(width: 16, height: 16)
                        Text(person.id == ownPersonId ? "You" : person.name).fhFont(.base, weight: .bold)
                    }
                    .foregroundStyle(active ? Color.white : FH.ink)
                    .padding(.horizontal, 18)
                    .frame(maxWidth: .infinity, minHeight: 56)
                    .background {
                        if active { MetalSurface(tone: .brand) }
                    }
                }
                .buttonStyle(PressableStyle())
                .accessibilityAddTraits(active ? [.isSelected] : [])
                .accessibilityLabel(person.id == ownPersonId ? "You, \(person.name)" : person.name)
            }
        }
        .padding(6)
        .chrome()
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Whose record")
        .sensoryFeedback(.selection, trigger: selected?.id)
    }
}
