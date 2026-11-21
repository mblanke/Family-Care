import SwiftUI

struct ContactsView: View {
    @Environment(AppSession.self) private var session
    @Environment(BannerCenter.self) private var banners
    @State private var contacts: [Contact] = []
    @Environment(PeopleStore.self) private var people
    @State private var showAdd = false
    @State private var editing: Contact?
    @State private var pendingDelete: Contact?

    private var emergency: [Contact] { contacts.filter(\.isEmergency) }
    private var regular: [Contact] { contacts.filter { !$0.isEmergency } }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                ScreenHeading(text: "Contacts")

                if !emergency.isEmpty {
                    Card(title: "Emergency", icon: "exclamationmark.triangle.fill") {
                        ForEach(emergency) { contact in
                            Well { contactBody(contact) }
                        }
                    }
                    .overlay(RoundedRectangle(cornerRadius: FH.cardRadius, style: .continuous)
                                .strokeBorder(FH.danger.opacity(0.4), lineWidth: 2))
                }
                if !regular.isEmpty {
                    CardGrid {
                        ForEach(regular) { contact in
                            Card { contactBody(contact) }
                        }
                    }
                }
                if contacts.isEmpty {
                    Card { Text("No contacts yet.").fhFont(.big).foregroundStyle(FH.inkSoft) }
                }

                if session.canEditSchedule {
                    BigButton(title: "Add a contact", icon: "plus") { showAdd = true }
                }
            }
            .padding(16)
        }
        .groundBackground()
        .task { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $showAdd) {
            ContactFormSheet(existing: nil, people: people.people) { await load() }
        }
        .sheet(item: $editing) { contact in
            ContactFormSheet(existing: contact, people: people.people) { await load() }
        }
        .confirmationDialog("Remove this contact?", isPresented: Binding(
            get: { pendingDelete != nil },
            set: { if !$0 { pendingDelete = nil } }
        ), titleVisibility: .visible) {
            Button("Remove", role: .destructive) {
                if let contact = pendingDelete { Task { await remove(contact) } }
            }
            Button("Keep it", role: .cancel) {}
        }
    }

    @ViewBuilder
    private func contactBody(_ contact: Contact) -> some View {
        let meta = ContactRole.meta(contact.role)
        let who = people.name(contact.personId)
        HStack(alignment: .center, spacing: 12) {
            Text(contact.name).fhFont(.big, weight: .bold)
            Spacer(minLength: 0)
            Chip(text: meta.label, systemImage: meta.icon)
        }
        if !who.isEmpty {
            Text("For \(who)").fhFont(.small, weight: .bold).foregroundStyle(FH.inkSoft)
        }
        if let notes = contact.notes, !notes.isEmpty {
            Text(notes).fhFont(.base).foregroundStyle(FH.inkSoft)
        }

        BigButton(title: "Call \(contact.name)", icon: "phone.fill", variant: .confirm) {
            if let url = URL(string: "tel:\(Format.dialable(contact.phone))") {
                UIApplication.shared.open(url)
            }
        }
        .accessibilityLabel("Call \(contact.name)")

        if let address = contact.address, !address.isEmpty {
            Button {
                let encoded = address.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? address
                if let url = URL(string: "https://maps.apple.com/?q=\(encoded)") {
                    UIApplication.shared.open(url)
                }
            } label: {
                Label(address, systemImage: "mappin.and.ellipse")
                    .fhFont(.base)
                    .underline()
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            }
            .buttonStyle(.plain)
            .foregroundStyle(FH.brandDark)
        }

        if session.canEditSchedule {
            HStack(spacing: 12) {
                BigButton(title: "Edit", icon: "square.and.pencil", variant: .secondary, fullWidth: false) {
                    editing = contact
                }
                .accessibilityLabel("Edit \(contact.name)")
                BigButton(title: "Remove", icon: "trash", variant: .secondary, fullWidth: false) {
                    pendingDelete = contact
                }
                .accessibilityLabel("Remove \(contact.name)")
            }
        }
    }

    private func load() async {
        await people.load()
        if let list: [Contact] = try? await APIClient.shared.get("/api/contacts") {
            contacts = list
        } else if contacts.isEmpty {
            banners.error("Couldn't load the contacts. Please try again.")
        }
    }

    private func remove(_ contact: Contact) async {
        do {
            let _: OkOut = try await APIClient.shared.delete("/api/contacts/\(contact.id)")
            banners.confirm("Contact removed")
            await load()
        } catch {
            banners.error("Couldn't remove the contact. Please try again.")
        }
    }
}

struct ContactFormSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(BannerCenter.self) private var banners
    var existing: Contact?
    var people: [Person]
    var onSaved: () async -> Void

    @State private var name = ""
    @State private var role = "doctor"
    @State private var phone = ""
    @State private var address = ""
    @State private var notes = ""
    @State private var personId: Int?
    @State private var isEmergency = false
    @State private var errorText: String?

    var body: some View {
        NavigationStack {
            Form {
                TextField("Name", text: $name)
                Picker("Who they are", selection: $role) {
                    ForEach(ContactRole.all, id: \.value) { option in
                        Text(option.value == "other" ? "Other" : option.label).tag(option.value)
                    }
                }
                Picker("For", selection: $personId) {
                    Text("Everyone").tag(Int?.none)
                    ForEach(people) { person in
                        Text(person.name).tag(Int?.some(person.id))
                    }
                }
                TextField("Phone", text: $phone).keyboardType(.phonePad)
                TextField("Address (optional)", text: $address)
                TextField("Notes (optional)", text: $notes)
                Toggle("Show at the top as an emergency number", isOn: $isEmergency).tint(FH.brand)
                if let errorText { InlineError(text: errorText) }
            }
            .fhFont(.base)
            .scrollContentBackground(.hidden)
            .groundBackground()
            .navigationTitle(existing == nil ? "Add a contact" : "Edit contact")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { Task { await save() } }
                        .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty
                                  || phone.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
            .onAppear {
                guard let existing else { return }
                name = existing.name
                role = existing.role
                phone = existing.phone
                address = existing.address ?? ""
                notes = existing.notes ?? ""
                personId = existing.personId
                isEmergency = existing.isEmergency
            }
        }
    }

    private func save() async {
        do {
            let body = ContactIn(name: name, role: role, phone: phone,
                                 address: address.isEmpty ? nil : address,
                                 notes: notes.isEmpty ? nil : notes,
                                 personId: personId, isEmergency: isEmergency)
            if let existing {
                let _: Contact = try await APIClient.shared.put("/api/contacts/\(existing.id)", body)
                banners.confirm("Contact saved")
            } else {
                let _: Contact = try await APIClient.shared.post("/api/contacts", body)
                banners.confirm("Contact added")
            }
            await onSaved()
            dismiss()
        } catch {
            errorText = "Couldn't save the contact. Please try again."
        }
    }
}
