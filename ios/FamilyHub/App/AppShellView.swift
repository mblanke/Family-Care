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
        case .medications: return "Meds"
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
    @State private var banners = BannerCenter()
    @State private var nav = Navigator()
    @State private var people = PeopleStore()

    var body: some View {
        Group {
            if sizeClass == .regular {
                splitLayout
            } else {
                tabLayout
            }
        }
        .bannerOverlay()
        .environment(banners)
        .environment(nav)
        .environment(people)
        .task { await people.load() }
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
            List(Screen.sidebar(for: session.role),
                 selection: Binding(get: { Optional(nav.selection) }, set: { nav.selection = $0 ?? .today })) { screen in
                Label(screen.title, systemImage: screen.icon)
                    .fhFont(.base, weight: .bold)
                    .frame(minHeight: FH.minTouch - 16)
                    .tag(screen)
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
                            MoreView()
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
            Button {
                Task { await session.setFontScale(size.next) }
            } label: {
                HStack(spacing: 6) {
                    Text("Aa").fhDisplay(.small)
                    // Phones have no room for the words beside Sign out; the label is still read aloud.
                    if !nav.isCompact {
                        Text(size.label).fhFont(.small, weight: .bold)
                    }
                }
                .fixedSize()
                .foregroundStyle(FH.ink)
                .padding(.horizontal, 12)
                .frame(minHeight: 40)
                .chrome()
            }
            .buttonStyle(PressableStyle())
            .accessibilityLabel("Text size: \(size.label). Tap to change")
        }
        ToolbarItem(placement: .topBarTrailing) {
            Button {
                Task { await session.logout() }
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "rectangle.portrait.and.arrow.right")
                    Text("Sign out").fhFont(.small, weight: .bold)
                }
                .fixedSize()
                .foregroundStyle(FH.ink)
                .padding(.horizontal, 12)
                .frame(minHeight: 40)
                .chrome()
            }
            .buttonStyle(PressableStyle())
            .accessibilityLabel("Sign out")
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

/// Everything that is not one of the four main tabs.
struct MoreView: View {
    @Environment(AppSession.self) private var session

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                ForEach(Screen.moreItems(for: session.role)) { screen in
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
            .padding(16)
        }
        .groundBackground()
    }
}
