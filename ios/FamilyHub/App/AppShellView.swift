import SwiftUI

/// Every destination in the app. iPhone shows five tabs (the rest live under More);
/// iPad shows them all in a sidebar.
enum Screen: String, CaseIterable, Identifiable, Hashable {
    case today, care, medications, lists, more
    case summary, wounds, schedule, month, bp, contacts, birthdays, accounts

    var id: String { rawValue }

    var title: String {
        switch self {
        case .today: return "Today"
        case .care: return "Care"
        case .medications: return "Medications"
        case .lists: return "Lists"
        case .more: return "More"
        case .summary: return "Summary for staff"
        case .wounds: return "Wound log"
        case .schedule: return "Schedule"
        case .month: return "Month"
        case .bp: return "Blood pressure"
        case .contacts: return "Contacts"
        case .birthdays: return "Birthdays"
        case .accounts: return "Accounts"
        }
    }

    var icon: String {
        switch self {
        case .today: return "sun.max.fill"
        case .care: return "cross.case.fill"
        case .medications: return "pills.fill"
        case .lists: return "checklist"
        case .more: return "ellipsis.circle.fill"
        case .summary: return "doc.text.fill"
        case .wounds: return "bandage.fill"
        case .schedule: return "calendar"
        case .month: return "calendar.badge.clock"
        case .bp: return "heart.fill"
        case .contacts: return "person.fill"
        case .birthdays: return "birthday.cake.fill"
        case .accounts: return "key.fill"
        }
    }

    /// The five iPhone tabs. Parents get a simpler set with no More menu.
    static func tabs(for role: Role) -> [Screen] {
        switch role {
        case .parent: return [.today, .medications, .lists, .bp, .contacts]
        case .family, .admin: return [.today, .care, .medications, .lists, .more]
        }
    }

    /// What sits under More on iPhone.
    static func moreItems(for role: Role) -> [Screen] {
        switch role {
        case .parent: return []
        case .family: return [.summary, .wounds, .schedule, .bp, .contacts, .birthdays]
        case .admin: return [.summary, .wounds, .schedule, .month, .bp, .contacts, .birthdays, .accounts]
        }
    }

    /// iPad sidebar: every destination, same grouping order.
    static func sidebar(for role: Role) -> [Screen] {
        tabs(for: role).filter { $0 != .more } + moreItems(for: role)
    }

    /// Whether this role can open the screen at all (on either layout).
    static func reachable(_ screen: Screen, for role: Role) -> Bool {
        sidebar(for: role).contains(screen)
    }

    private static let groups: [(title: String, screens: [Screen])] = [
        ("Care", [.today, .care, .summary, .wounds, .medications, .bp]),
        ("Plans", [.lists, .schedule, .month]),
        ("People", [.contacts, .birthdays]),
        ("Admin", [.accounts]),
    ]

    /// The given screens in titled groups (Care, Plans, People, Admin), empty groups left out.
    static func sections(of screens: [Screen]) -> [(title: String, screens: [Screen])] {
        groups.map { ($0.title, $0.screens.filter(screens.contains)) }.filter { !$0.1.isEmpty }
    }
}

/// App-wide navigation state, so Today's cards and quick-add buttons can jump to a screen.
@Observable
@MainActor
final class Navigator {
    var selection: Screen = .today
    var morePath: [Screen] = []
    var isCompact = true
    /// Set to ask the Care screen to open its "add" sheet with this kind preselected.
    var careComposer: NoteKind?

    func go(_ screen: Screen, role: Role) {
        guard Screen.reachable(screen, for: role) else { return }
        if !isCompact || Screen.tabs(for: role).contains(screen) {
            selection = screen
            morePath = []
        } else if Screen.moreItems(for: role).contains(screen) {
            selection = .more
            morePath = [screen]
        }
    }
}

struct AppShellView: View {
    @Environment(AppSession.self) private var session
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.fhScale) private var fontFactor
    /// Size of the iPad content column, measured so screens know when two columns fit.
    @State private var detailSize = CGSize.zero
    @Environment(BannerCenter.self) private var banners
    @Environment(Navigator.self) private var nav
    @Environment(PeopleStore.self) private var people
    @State private var confirmSignOut = false

    var body: some View {
        Group {
            if sizeClass == .regular {
                splitLayout
            } else {
                tabLayout
            }
        }
        .bannerOverlay()
        .task {
            people.ownPersonId = session.role == .parent ? session.user?.personId : nil
            await people.load()
        }
        .onAppear {
            nav.isCompact = sizeClass != .regular
            debugSelectTab()
        }
        .onChange(of: sizeClass) {
            nav.isCompact = sizeClass != .regular
            // Keep the current screen reachable when the layout flips (iPad multitasking).
            let current = nav.morePath.last ?? nav.selection
            if current != .more { nav.go(current, role: session.role) }
        }
        .sensoryFeedback(.success, trigger: banners.confirmCount)
        .sensoryFeedback(.error, trigger: banners.errorCount)
        .signOutConfirmation(isPresented: $confirmSignOut)
    }

    /// Debug-build hook: FH_AUTO_TAB jumps straight to a screen so simulator
    /// test runs can screenshot each one. Not compiled into release.
    private func debugSelectTab() {
        #if DEBUG
        if let raw = ProcessInfo.processInfo.environment["FH_AUTO_TAB"] {
            // Old names from before To-do and Grocery merged into Lists.
            let name = (raw == "todo" || raw == "grocery") ? "lists" : raw
            if let screen = Screen(rawValue: name) { nav.go(screen, role: session.role) }
        }
        #endif
    }

    @State private var columnVisibility = NavigationSplitViewVisibility.all

    // iPad: sidebar navigation.
    private var splitLayout: some View {
        NavigationSplitView(columnVisibility: $columnVisibility) {
            List(selection: Binding(get: { Optional(nav.selection) }, set: { nav.selection = $0 ?? .today })) {
                ForEach(Screen.sections(of: Screen.sidebar(for: session.role)), id: \.title) { section in
                    Section(section.title) {
                        ForEach(section.screens) { screen in
                            Label(screen.title, systemImage: screen.icon)
                                .fhFont(.base, weight: .bold)
                                .frame(minHeight: FH.minTouch - 16)
                                .tag(screen)
                        }
                    }
                }
                // Parents never see Sign out: getting back in needs the password.
                if session.role != .parent {
                    Section {
                        Button {
                            confirmSignOut = true
                        } label: {
                            Label("Sign out", systemImage: "rectangle.portrait.and.arrow.right")
                                .fhFont(.base, weight: .bold)
                                .foregroundStyle(FH.ink)
                                .frame(minHeight: FH.minTouch - 16)
                        }
                    }
                }
            }
            .listStyle(.sidebar)
            .scrollContentBackground(.hidden)
            .groundBackground()
            .navigationTitle(session.appDisplayName)
            .toolbar { headerToolbar }
        } detail: {
            NavigationStack {
                screenView(nav.selection == .more ? .today : nav.selection)
                    .navigationTitle(nav.selection.title)
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbarBackground(.visible, for: .navigationBar)
            }
            // Measured behind the content and past the keyboard, so typing never flips the layout.
            .background {
                Color.clear
                    .ignoresSafeArea(.keyboard)
                    .onGeometryChange(for: CGSize.self) { $0.size } action: { detailSize = $0 }
            }
            .environment(\.fhWide, WideLayout.isWide(width: detailSize.width, height: detailSize.height,
                                                     fontFactor: fontFactor))
        }
    }

    // iPhone: five tabs.
    private var tabLayout: some View {
        @Bindable var nav = nav
        return TabView(selection: $nav.selection) {
            ForEach(Screen.tabs(for: session.role)) { screen in
                Group {
                    if screen == .more {
                        NavigationStack(path: $nav.morePath) {
                            MoreView { confirmSignOut = true }
                                .navigationTitle("More")
                                .toolbar { headerToolbar }
                                .toolbarBackground(.visible, for: .navigationBar)
                                .navigationDestination(for: Screen.self) { destination in
                                    screenView(destination)
                                        .navigationTitle(destination.title)
                                        .navigationBarTitleDisplayMode(.inline)
                                        .toolbarBackground(.visible, for: .navigationBar)
                                }
                        }
                    } else {
                        NavigationStack {
                            screenView(screen)
                                .navigationTitle(screen == .today ? session.appDisplayName : screen.title)
                                .toolbar { headerToolbar }
                                .toolbarBackground(.visible, for: .navigationBar)
                        }
                    }
                }
                .tabItem { Label(screen.title, systemImage: screen.icon) }
                .tag(screen)
            }
        }
    }

    @ToolbarContentBuilder
    private var headerToolbar: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            let size = session.storedScale
            Menu {
                Picker("Text size", selection: Binding(get: { size }, set: { next in
                    Task { await session.setFontScale(next) }
                })) {
                    ForEach(FHScale.choices(for: session.role), id: \.self) { option in
                        Text(option.label).tag(option)
                    }
                }
            } label: {
                HStack(spacing: 6) {
                    Text("Aa").fhDisplay(.small)
                    Text(size.label).fhFont(.small, weight: .bold)
                }
                .fixedSize()
                .foregroundStyle(FH.ink)
                .padding(.horizontal, 12)
                .frame(minHeight: 44)
                .chrome()
            }
            .accessibilityLabel("Text size: \(size.label)")
        }
    }

    @ViewBuilder
    private func screenView(_ screen: Screen) -> some View {
        switch screen {
        case .today: TodayView()
        case .care: CareLogView()
        case .medications: MedicationsView()
        case .lists: ListsView()
        case .more: MoreView()
        case .summary: SummaryView()
        case .wounds: WoundsView()
        case .schedule: ScheduleView()
        case .month: MonthView()
        case .bp: BpLogView()
        case .contacts: ContactsView()
        case .birthdays: BirthdaysView()
        case .accounts: AccountsView()
        }
    }
}

/// To-do and Grocery under one tab.
struct ListsView: View {
    @AppStorage("fh.listsTab") private var tab = "todo"

    var body: some View {
        VStack(spacing: 0) {
            SegControl(options: [("todo", "To-do"), ("grocery", "Grocery")], selection: $tab)
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
            if tab == "grocery" {
                GroceryView()
            } else {
                TodoView()
            }
        }
        .groundBackground()
    }
}

/// Everything that is not one of the four main tabs, in groups, with Sign out at the end.
struct MoreView: View {
    @Environment(AppSession.self) private var session
    var onSignOut: () -> Void = {}

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                ForEach(Screen.sections(of: Screen.moreItems(for: session.role)), id: \.title) { section in
                    Text(section.title)
                        .fhFont(.small, weight: .bold)
                        .foregroundStyle(FH.inkSoft)
                        .accessibilityAddTraits(.isHeader)
                        .padding(.top, 8)
                    ForEach(section.screens) { screen in
                    NavigationLink(value: screen) {
                        HStack(spacing: 14) {
                            Image(systemName: screen.icon)
                                .font(.system(size: 28, weight: .semibold))
                                .foregroundStyle(FH.brand)
                                .frame(width: 44)
                            Text(screen.title).fhFont(.big, weight: .bold).foregroundStyle(FH.ink)
                            Spacer(minLength: 0)
                            Image(systemName: "chevron.right").foregroundStyle(FH.inkSoft)
                        }
                        .padding(.horizontal, 20)
                        .frame(maxWidth: .infinity, minHeight: FH.minTouch + 12)
                        .glass()
                    }
                    .buttonStyle(PressableStyle())
                    }
                }
                if session.role != .parent {
                    BigButton(title: "Sign out", icon: "rectangle.portrait.and.arrow.right", variant: .secondary,
                              action: onSignOut)
                        .padding(.top, 20)
                }
            }
            .padding(16)
        }
        .groundBackground()
    }
}

extension View {
    /// "Sign out?" with the consequence spelled out, shared by the More list and the iPad sidebar.
    func signOutConfirmation(isPresented: Binding<Bool>) -> some View {
        modifier(SignOutConfirmation(isPresented: isPresented))
    }
}

private struct SignOutConfirmation: ViewModifier {
    @Environment(AppSession.self) private var session
    @Binding var isPresented: Bool

    func body(content: Content) -> some View {
        content.confirmationDialog("Sign out?", isPresented: $isPresented, titleVisibility: .visible) {
            Button("Sign out", role: .destructive) { Task { await session.logout() } }
            Button("Stay signed in", role: .cancel) {}
        } message: {
            Text("You'll need the password to get back in.")
        }
    }
}
