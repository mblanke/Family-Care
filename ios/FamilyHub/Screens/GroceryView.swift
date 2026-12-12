import SwiftUI

struct GroceryView: View {
    @Environment(BannerCenter.self) private var banners
    @State private var items: [GroceryItem] = []
    @State private var filter = "all"          // costco | grocery | all
    @State private var newName = ""
    @State private var newStore = "either"     // item store vocab: costco | grocery | either
    @State private var confirmClear = false
    @State private var editing: GroceryItem?
    @State private var editText = ""
    @State private var loadFailed = false

    private static let storeLabels = ["costco": "Costco", "grocery": "Grocery store", "either": "Either store"]

    /// In "All", one section per store (empty ones say so); otherwise a single section.
    private var sections: [(key: String, title: String?, items: [GroceryItem])] {
        let sorted = { (group: [GroceryItem]) in
            group.sorted { (!$0.checked && $1.checked) || ($0.checked == $1.checked && $0.id < $1.id) }
        }
        if filter == "all" {
            return ["costco", "grocery", "either"].map { store in
                (store, Self.storeLabels[store], sorted(items.filter { $0.store == store }))
            }
        }
        return [(filter, Self.storeLabels[filter], sorted(items))]
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                SegControl(options: [("costco", "Costco"), ("grocery", "Grocery store"), ("all", "All")],
                           selection: $filter)
                .accessibilityLabel("Which store")

                Card {
                    HStack(spacing: 10) {
                        TextField("Add an item", text: $newName)
                            .fhField()
                            .fhFont(.base)
                            .onSubmit { Task { await add() } }
                            .accessibilityLabel("New grocery item")
                        BigButton(title: "Add", icon: "plus", fullWidth: false) {
                            Task { await add() }
                        }
                        .disabled(newName.trimmingCharacters(in: .whitespaces).isEmpty)
                    }
                    // Store choice under the field, so the field keeps the width on a phone.
                    FlowLayout(spacing: 8) {
                        ForEach([("either", "Either store"), ("costco", "Costco"), ("grocery", "Grocery store")], id: \.0) { option in
                            FilterChip(title: option.1, selected: newStore == option.0) { newStore = option.0 }
                        }
                    }
                    .accessibilityElement(children: .contain)
                    .accessibilityLabel("Store for the new item")
                }

                if loadFailed && items.isEmpty {
                    LoadFailedCard { await load() }
                }

                CardGrid {
                    ForEach(sections, id: \.key) { section in
                        Card(title: section.title, icon: "cart.fill") {
                            if section.items.isEmpty && !loadFailed {
                                Text(filter == "all" ? "Nothing needed." : "Nothing on this list yet.")
                                    .fhFont(.base)
                                    .foregroundStyle(FH.inkSoft)
                            }
                            ForEach(section.items) { item in
                                row(item)
                            }
                        }
                    }
                }

                if items.contains(where: \.checked) {
                    BigButton(title: "Delete checked items", icon: "trash", variant: .secondary) {
                        confirmClear = true
                    }
                }
            }
            .padding(16)
        }
        .groundBackground()
        .task(id: filter) { await load() }
        .refreshable { await load() }
        .confirmationDialog("Delete all checked items?", isPresented: $confirmClear, titleVisibility: .visible) {
            Button("Delete", role: .destructive) { Task { await clearChecked() } }
            Button("Keep them", role: .cancel) {}
        } message: {
            Text("They come off the list for everyone.")
        }
        .alert("Edit item", isPresented: Binding(
            get: { editing != nil },
            set: { if !$0 { editing = nil } }
        )) {
            TextField("Item", text: $editText)
            Button("Save") { if let item = editing { Task { await rename(item) } } }
            Button("Delete", role: .destructive) { if let item = editing { Task { await removeOne(item) } } }
            Button("Cancel", role: .cancel) {}
        }
    }

    private func row(_ item: GroceryItem) -> some View {
        HStack(alignment: .top, spacing: 14) {
            CheckSquare(done: item.checked, itemName: item.name) {
                Task { await check(item) }
            }

            // Name gets the full row width; the quantity sits underneath it.
            VStack(alignment: .leading, spacing: 6) {
                Text(item.name)
                    .fhFont(.big)
                    .strikethrough(item.checked)
                    .foregroundStyle(item.checked ? FH.inkSoft : FH.ink)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if filter != "all" && item.store == "either" {
                    Text("Either store")
                        .fhFont(.small)
                        .foregroundStyle(FH.inkSoft)
                }
                if item.checked {
                    Text("Quantity \(item.qty)")
                        .fhFont(.base)
                        .foregroundStyle(FH.inkSoft)
                } else {
                    BigStepper(label: item.name,
                               value: Binding(get: { item.qty }, set: { newValue in Task { await setQty(item, newValue) } }),
                               range: 1...999,
                               size: .base,
                               showLabel: false,
                               downLabel: "One fewer \(item.name)",
                               upLabel: "One more \(item.name)")
                }
            }

            IconButton(systemName: "pencil", label: "Edit \(item.name)") {
                editText = item.name
                editing = item
            }
        }
        .opacity(item.checked ? 0.6 : 1)
    }

    private func load() async {
        var query: [URLQueryItem] = []
        if filter != "all" { query.append(URLQueryItem(name: "store", value: filter)) }
        if let list: [GroceryItem] = try? await APIClient.shared.get("/api/grocery", query: query) {
            items = list
            loadFailed = false
        } else if items.isEmpty {
            loadFailed = true
        }
    }

    private func add() async {
        let name = newName.trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty else { return }
        struct GroceryIn: Encodable { var name: String; var store: String }
        do {
            let _: GroceryItem = try await APIClient.shared.post("/api/grocery", GroceryIn(name: name, store: newStore))
            newName = ""
            banners.confirm("Added to the list")
            await load()
        } catch {
            banners.error("Couldn't add the item. Please try again.")
        }
    }

    private func check(_ item: GroceryItem) async {
        struct CheckIn: Encodable { var checked: Bool }
        // Optimistic: flip it now; on failure reload so the screen matches the server.
        if let i = items.firstIndex(where: { $0.id == item.id }) { items[i].checked = !item.checked }
        do {
            let _: GroceryItem = try await APIClient.shared.post("/api/grocery/\(item.id)/check", CheckIn(checked: !item.checked))
        } catch {
            banners.error("Couldn't save. Please try again.")
            await load()
        }
    }

    private func setQty(_ item: GroceryItem, _ qty: Int) async {
        guard qty != item.qty else { return }
        struct QtyIn: Encodable { var qty: Int }
        if let i = items.firstIndex(where: { $0.id == item.id }) { items[i].qty = max(1, qty) }
        do {
            let _: GroceryItem = try await APIClient.shared.post("/api/grocery/\(item.id)/qty", QtyIn(qty: max(1, qty)))
        } catch {
            banners.error("Couldn't save. Please try again.")
            await load()
        }
    }

    private func rename(_ item: GroceryItem) async {
        let name = editText.trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty, name != item.name else { return }
        struct NameIn: Encodable { var name: String }
        if let i = items.firstIndex(where: { $0.id == item.id }) { items[i].name = name }
        do {
            let _: GroceryItem = try await APIClient.shared.put("/api/grocery/\(item.id)", NameIn(name: name))
        } catch {
            banners.error("Couldn't save. Please try again.")
            await load()
        }
    }

    private func removeOne(_ item: GroceryItem) async {
        items.removeAll { $0.id == item.id }
        do {
            let _: OkOut = try await APIClient.shared.delete("/api/grocery/\(item.id)")
        } catch {
            banners.error("Couldn't delete the item. \(ErrorCopy.message(for: error))")
            await load()
        }
    }

    private func clearChecked() async {
        do {
            let _: RemovedOut = try await APIClient.shared.post("/api/grocery/clear-checked")
            banners.confirm("Checked items deleted")
            await load()
        } catch {
            banners.error("Couldn't remove the checked items. Please try again.")
        }
    }
}
