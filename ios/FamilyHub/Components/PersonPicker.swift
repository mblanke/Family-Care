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

    func load(force: Bool = false) async {
        guard people.isEmpty || force else { return }
        do {
            let list: [Person] = try await APIClient.shared.get("/api/people")
            people = list
            loadFailed = false
            let remembered = UserDefaults.standard.integer(forKey: Self.selectedKey)
            selected = Self.pick(from: list, current: selected?.id, remembered: remembered)
        } catch {
            loadFailed = people.isEmpty
        }
    }

    /// Keep the current choice if it still exists, else the remembered one, else the first.
    nonisolated static func pick(from list: [Person], current: Int?, remembered: Int) -> Person? {
        list.first { $0.id == current } ?? list.first { $0.id == remembered } ?? list.first
    }

    func select(id: Int?) {
        if let person = people.first(where: { $0.id == id }) { selected = person }
    }

    func name(_ id: Int?) -> String {
        people.first { $0.id == id }?.name ?? ""
    }
}

struct PersonPicker: View {
    var people: [Person]
    @Binding var selected: Person?

    init(people: [Person], selected: Binding<Person?>) {
        self.people = people
        self._selected = selected
    }

    @MainActor
    init(store: PeopleStore) {
        self.people = store.people
        self._selected = Binding(get: { store.selected }, set: { store.selected = $0 })
    }

    var body: some View {
        HStack(spacing: 8) {
            ForEach(people) { person in
                Button {
                    selected = person
                } label: {
                    HStack(spacing: 6) {
                        Circle().fill(FH.personColor(person)).frame(width: 14, height: 14)
                        Text(person.name).fhFont(.base, weight: selected?.id == person.id ? .bold : .regular)
                    }
                    .foregroundStyle(selected?.id == person.id ? .white : FH.ink)
                    .frame(maxWidth: .infinity, minHeight: FH.minTouch)
                    .background(
                        selected?.id == person.id ? FH.brand : FH.secondary,
                        in: RoundedRectangle(cornerRadius: 12)
                    )
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(selected?.id == person.id ? [.isSelected] : [])
            }
        }
        .sensoryFeedback(.selection, trigger: selected?.id)
    }
}
