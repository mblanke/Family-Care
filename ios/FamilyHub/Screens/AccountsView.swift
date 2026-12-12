import SwiftUI

/// Admin-only account management: create + deactivate (no delete or password
/// change exists in the API — parity with the web).
struct AccountsView: View {
    @Environment(BannerCenter.self) private var banners
    @State private var accounts: [Account] = []
    @State private var people: [Person] = []
    @State private var showAdd = false
    @State private var pendingDeactivate: Account?
    @State private var loadFailed = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                BigButton(title: "Create an account", icon: "plus", fullWidth: false) { showAdd = true }

                Card(title: "Existing accounts", icon: "person.2.fill") {
                    if accounts.isEmpty && loadFailed {
                        InlineError(text: "Couldn't load the accounts.")
                        BigButton(title: "Try again", icon: "arrow.clockwise", variant: .secondary, fullWidth: false) {
                            Task { await load() }
                        }
                    } else if accounts.isEmpty {
                        Text("No accounts yet.").fhFont(.base).foregroundStyle(FH.inkSoft)
                    }
                    ForEach(accounts) { account in
                        Well {
                            // Side by side when it fits, stacked on a narrow phone.
                            ViewThatFits(in: .horizontal) {
                                HStack(spacing: 12) { accountRow(account) }
                                VStack(alignment: .leading, spacing: 10) { accountRow(account) }
                            }
                        }
                    }
                }
            }
            .padding(16)
        }
        .groundBackground()
        .task { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $showAdd) {
            AccountFormSheet(people: people) { await load() }
        }
        .confirmationDialog("Deactivate this account?", isPresented: Binding(
            get: { pendingDeactivate != nil },
            set: { if !$0 { pendingDeactivate = nil } }
        ), titleVisibility: .visible) {
            Button("Deactivate", role: .destructive) {
                if let account = pendingDeactivate { Task { await deactivate(account) } }
            }
            Button("Keep it", role: .cancel) {}
        }
    }

    @ViewBuilder
    private func accountRow(_ account: Account) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(account.displayName)
                .fhFont(.big, weight: .bold)
                .foregroundStyle(account.isActive ? FH.ink : FH.inkSoft)
            Text(account.username + (account.isActive ? "" : " · inactive"))
                .fhFont(.base)
                .foregroundStyle(FH.inkSoft)
        }
        Spacer(minLength: 0)
        Chip(text: Self.roleLabel(account.role))
        if account.isActive {
            BigButton(title: "Deactivate", variant: .secondary, fullWidth: false) {
                pendingDeactivate = account
            }
        }
    }

    private static func roleLabel(_ role: Role) -> String {
        switch role {
        case .admin: return "Admin"
        case .family: return "Family"
        case .parent: return "Parent"
        }
    }

    private func load() async {
        async let accountsReq: [Account]? = try? APIClient.shared.get("/api/accounts")
        async let peopleReq: [Person]? = try? APIClient.shared.get("/api/people")
        if let list = await accountsReq { accounts = list; loadFailed = false } else if accounts.isEmpty { loadFailed = true }
        if let list = await peopleReq { people = list }
    }

    private func deactivate(_ account: Account) async {
        do {
            let _: Account = try await APIClient.shared.post("/api/accounts/\(account.id)/deactivate")
            banners.confirm("Deactivated \(account.displayName)")
            await load()
        } catch {
            banners.error(ErrorCopy.message(for: error))
        }
    }
}

struct AccountFormSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(BannerCenter.self) private var banners
    var people: [Person]
    var onSaved: () async -> Void

    @State private var username = ""
    @State private var password = ""
    @State private var displayName = ""
    @State private var role = "family"
    @State private var personId: Int?
    @State private var errorText: String?

    private var canSave: Bool {
        !username.isEmpty && !password.isEmpty && !displayName.isEmpty && (role != "parent" || personId != nil)
    }
    private var hasChanges: Bool { !(username + password + displayName).isEmpty || role != "family" }

    var body: some View {
        NavigationStack {
            Form {
                FieldLabel(title: "Username") {
                    TextField("", text: $username)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .fhField()
                }
                FieldLabel(title: "Password") { SecureField("", text: $password).fhField() }
                FieldLabel(title: "Display name") { TextField("", text: $displayName).fhField() }
                Picker("Role", selection: $role) {
                    Text("Family: adds and edits").tag("family")
                    Text("Parent: simple Today-first view").tag("parent")
                    Text("Admin: everything").tag("admin")
                }
                if role == "parent" {
                    Picker("Which parent is this account for?", selection: $personId) {
                        Text("Choose…").tag(Int?.none)
                        ForEach(people) { person in
                            Text(person.name).tag(Int?.some(person.id))
                        }
                    }
                    if personId == nil {
                        Text("Choose which parent this account is for.").foregroundStyle(FH.inkSoft)
                    }
                }
                if let errorText { InlineError(text: errorText) }
            }
            .fhFont(.base)
            .scrollContentBackground(.hidden)
            .groundBackground()
            .navigationTitle("Create an account")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Create") { Task { await save() } }.disabled(!canSave)
                }
            }
            .formSheetGuard(hasChanges: hasChanges, saveTitle: "Create account", canSave: canSave) {
                Task { await save() }
            }
        }
    }

    private func save() async {
        do {
            let body = AccountIn(username: username, password: password, displayName: displayName,
                                 role: role, personId: role == "parent" ? personId : nil)
            let _: Account = try await APIClient.shared.post("/api/accounts", body)
            banners.confirm("Account created")
            await onSaved()
            dismiss()
        } catch {
            errorText = "Couldn't create the account. \(ErrorCopy.message(for: error))"
        }
    }
}
