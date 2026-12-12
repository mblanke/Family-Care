import SwiftUI

struct BirthdaysView: View {
    @Environment(AppSession.self) private var session
    @Environment(BannerCenter.self) private var banners
    @State private var birthdays: [Birthday] = []
    @State private var showAdd = false
    @State private var pendingDelete: Birthday?
    @State private var loadFailed = false

    private static let months = ["January", "February", "March", "April", "May", "June",
                                 "July", "August", "September", "October", "November", "December"]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                if loadFailed && birthdays.isEmpty {
                    LoadFailedCard { await load() }
                }

                Card {
                    if birthdays.isEmpty && !loadFailed {
                        Text("No birthdays yet.").fhFont(.big).foregroundStyle(FH.inkSoft)
                    }
                    ForEach(birthdays) { birthday in
                        Well {
                            HStack(spacing: 14) {
                                Image(systemName: "birthday.cake.fill")
                                    .font(.system(size: 28))
                                    .foregroundStyle(FH.brand)
                                    .accessibilityHidden(true)
                                Text(birthday.name).fhFont(.big, weight: .bold)
                                Spacer(minLength: 0)
                                Text("\(Self.months[max(0, min(11, birthday.month - 1))]) \(birthday.day)"
                                     + (birthday.year.map { ", \($0)" } ?? ""))
                                    .fhFont(.big)
                                if session.canEditSchedule {
                                    IconButton(systemName: "trash", label: "Delete \(birthday.name)") {
                                        pendingDelete = birthday
                                    }
                                }
                            }
                        }
                    }
                }

                if session.canEditSchedule {
                    BigButton(title: "Add a birthday", icon: "plus", fullWidth: false) { showAdd = true }
                }
            }
            .padding(16)
        }
        .groundBackground()
        .task { await load() }
        .refreshable { await load() }
        .sheet(isPresented: $showAdd) {
            BirthdayFormSheet { await load() }
        }
        .confirmationDialog("Delete this birthday?", isPresented: Binding(
            get: { pendingDelete != nil },
            set: { if !$0 { pendingDelete = nil } }
        ), titleVisibility: .visible) {
            Button("Delete", role: .destructive) {
                if let birthday = pendingDelete { Task { await remove(birthday) } }
            }
            Button("Keep it", role: .cancel) {}
        }
    }

    private func load() async {
        if let list: [Birthday] = try? await APIClient.shared.get("/api/birthdays") {
            birthdays = list
            loadFailed = false
        } else if birthdays.isEmpty {
            loadFailed = true
        }
    }

    private func remove(_ birthday: Birthday) async {
        do {
            let _: OkOut = try await APIClient.shared.delete("/api/birthdays/\(birthday.id)")
            banners.confirm("Birthday deleted")
            await load()
        } catch {
            banners.error("Couldn't delete the birthday. \(ErrorCopy.message(for: error))")
        }
    }
}

struct BirthdayFormSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(BannerCenter.self) private var banners
    var onSaved: () async -> Void

    @State private var name = ""
    @State private var month = 1
    @State private var day = 1
    @State private var yearText = ""
    @State private var errorText: String?

    private var yearOK: Bool { BirthdayRules.isValidYear(yearText) }
    private var canSave: Bool { !name.trimmingCharacters(in: .whitespaces).isEmpty && yearOK }

    var body: some View {
        NavigationStack {
            Form {
                FieldLabel(title: "Name") { TextField("", text: $name).fhField() }
                Picker("Month", selection: $month) {
                    ForEach(1...12, id: \.self) { m in
                        Text(DateFormatter().monthSymbols[m - 1]).tag(m)
                    }
                }
                Picker("Day", selection: $day) {
                    ForEach(1...BirthdayRules.maxDay(month: month), id: \.self) { d in
                        Text("\(d)").tag(d)
                    }
                }
                .onChange(of: month) { day = min(day, BirthdayRules.maxDay(month: month)) }
                FieldLabel(title: "Birth year", optional: true) {
                    TextField("", text: $yearText).keyboardType(.numberPad).fhField()
                    if yearOK {
                        Text("Lets the app say \"turning 80\".").fhFont(.small).foregroundStyle(FH.inkSoft)
                    } else {
                        InlineError(text: "Type a four-digit year, like 1946.")
                    }
                }
                if let errorText { InlineError(text: errorText) }
            }
            .fhFont(.base)
            .scrollContentBackground(.hidden)
            .groundBackground()
            .navigationTitle("Add a birthday")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { Task { await save() } }.disabled(!canSave)
                }
            }
            .formSheetGuard(hasChanges: !(name + yearText).isEmpty || month != 1 || day != 1,
                            saveTitle: "Save birthday", canSave: canSave) {
                Task { await save() }
            }
        }
    }

    private func save() async {
        struct BirthdayIn: Encodable {
            var name: String
            var month: Int
            var day: Int
            var year: Int?
        }
        do {
            let body = BirthdayIn(name: name, month: month, day: day, year: Int(yearText))
            let _: Birthday = try await APIClient.shared.post("/api/birthdays", body)
            banners.confirm("Birthday added")
            await onSaved()
            dismiss()
        } catch {
            errorText = "Couldn't add the birthday. \(ErrorCopy.message(for: error))"
        }
    }
}

/// Pure rules for the birthday form (unit-tested).
enum BirthdayRules {
    /// Days in the month; February allows the 29th since a birthday has no fixed year.
    static func maxDay(month: Int) -> Int {
        switch month {
        case 2: return 29
        case 4, 6, 9, 11: return 30
        default: return 31
        }
    }

    /// Blank (optional) or a plausible four-digit year no later than this year.
    static func isValidYear(_ text: String, now: Date = Date()) -> Bool {
        let trimmed = text.trimmingCharacters(in: .whitespaces)
        if trimmed.isEmpty { return true }
        guard trimmed.count == 4, let year = Int(trimmed) else { return false }
        return (1900...Calendar.current.component(.year, from: now)).contains(year)
    }
}
