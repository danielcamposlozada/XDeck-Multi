import SwiftUI

final class AppDelegate: NSObject, NSApplicationDelegate {
    // SwiftUI's WindowGroup persists the window frame to UserDefaults under an
    // auto-generated "NSWindow Frame ..." key and restores it on every launch, without checking
    // that the screen it was on is still there, and in a way that races with ContentView's
    // first fit to the columns. Clearing it before the window is created leaves the frame to
    // `WindowFrameKeeper` (ContentView), which saves it under its own key and restores it only
    // when it's still on a screen; otherwise the window gets `.defaultSize` and fits the columns.
    func applicationWillFinishLaunching(_ notification: Notification) {
        // The deck is one window; macOS's tab bar would only take space above the columns.
        NSWindow.allowsAutomaticWindowTabbing = false
        // Before any view asks for them (the Typography and Post Font settings).
        BundledFonts.register()
        // Before any view reads the skin settings: the choices from before skins move into 𝕏 Default.
        SkinSettings.migrateIfNeeded()
        let defaults = UserDefaults.standard
        for key in defaults.dictionaryRepresentation().keys where key.hasPrefix("NSWindow Frame ") {
            defaults.removeObject(forKey: key)
        }
    }

    // Without this, macOS also restores the window from the previous launch, on top of
    // `WindowFrameKeeper` restoring the frame.
    func applicationShouldRestoreApplicationState(_ app: NSApplication) -> Bool { false }
    func applicationShouldSaveApplicationState(_ app: NSApplication) -> Bool { false }
}

@main
struct XDeckApp: App {
    @NSApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    private let appConfig = AppConfig.loadConfig()
    @StateObject private var deckCommands = DeckCommands()

    var body: some Scene {
        WindowGroup {
            if let appConfig {
                ContentView(appConfig: appConfig)
                    .environmentObject(deckCommands)
            } else {
                ConfigErrorView()
            }
        }
        .windowStyle(.hiddenTitleBar)
        // A rough starting size shown before login and before the actual column content has
        // rendered. On the first launch (no saved frame) ContentView resizes the window to fit the
        // real rendered content width once it's known, since the exact fit can't be computed in advance (WebView/scrollbar
        // rendering introduces small, hard-to-predict width differences).
        .defaultSize(width: AppConfig.defaultWindowWidth, height: AppConfig.defaultWindowHeight)
        .commands {
            DeckMenuCommands(deck: deckCommands)
        }
    }
}

/// Connects the menu bar to the deck: `ContentView` publishes what the menus show in `state` and
/// handles the commands in `perform`.
final class DeckCommands: ObservableObject {
    enum Command {
        case zoomIn, zoomOut, actualSize, refreshAll, fitWindow
        case goToColumn(Int), nextColumn, previousColumn
        case back, reloadColumn, renameColumn, narrowerColumn, widerColumn, resetWidth, scrollToTop
        case moveLeft, moveRight
        case removeColumn
        case goToColumnOrSearch, editColumns, showShortcuts
        case setAutoRefresh(AppConfig.Column.Refresh?)
        case setShowUnreadCounts(Bool)
        case setAppearance(AppearanceMode)
        case setSkin(String)
        case setVariant(String)
        case setExtra(String, Bool)
        case resetSkin
        /// nil: Skin Default, in these four.
        case setTheme(String?)
        case setAccent(String?)
        case setTypography(String?)
        case setPostFont(String?)
    }

    struct State: Equatable {
        /// Whether a deck is open at all (not the settings error screen).
        var hasDeck = false
        /// Whether the columns are on screen and can take commands (not during login or while the
        /// Columns window is open).
        var isDeckShown = false
        var columnTitles: [String] = []
        var activeIndex: Int? = nil
        var canGoBack = false
        /// Whether the active column has a page (a profile column waits for its account's sign-in).
        var hasPage = false
        /// Whether the active column has a width of its own (Reset Width).
        var activeHasWidth = false
        var hasFixedColumnWidth = false
        var canZoomIn = true
        var canZoomOut = true
        /// The active column's Auto Refresh (nil: Off).
        var activeRefresh: AppConfig.Column.Refresh? = nil
        var showsUnreadCounts = true
        var appearanceMode: AppearanceMode = .system
        /// Whether the pages are still switching to the last light or dark chosen.
        var isAppearanceUpdating = false
        var skinID = "none"
        var variantID = "default"
        /// The current skin's extras and whether each is on.
        var extras: [String: Bool] = [:]
        /// Whether the current skin has a customization (Reset to Skin Defaults).
        var isCustomized = false
        /// The current skin's customization; nil fields are Skin Default.
        var themeID: String? = nil
        var accentHex: String? = nil
        var typographyID: String? = nil
        var postFontID: String? = nil
        /// What sets 𝕏's light or dark mode ("Nord theme"), if anything; Appearance can't change then.
        var appearanceLockName: String? = nil
    }

    @Published var state = State()
    var perform: ((Command) -> Void)?

    func send(_ command: Command) {
        perform?(command)
    }
}

struct DeckMenuCommands: Commands {
    @ObservedObject var deck: DeckCommands

    private static let gitHubUrl = URL(string: "https://github.com/danielcamposlozada/XDeck-Multi")!

    var body: some Commands {
        let state = deck.state
        let columnCount = state.columnTitles.count
        let hasActive = state.isDeckShown && state.activeIndex != nil

        // Straight to the folder, as the toolbar's gear button does: settings.json is edited there.
        CommandGroup(replacing: .appSettings) {
            Button("Open Settings Folder…") {
                NSWorkspace.shared.open(AppConfig.configDirectoryUrl)
            }
            .keyboardShortcut(",")
        }
        // The deck is a single window: "New Window" would open a second deck with the same columns.
        CommandGroup(replacing: .newItem) { }
        // The Find submenu (Find… ⌘F, Use Selection for Find ⌘E, Find Next ⌘G…) would take ⌘F and ⌘E
        // from Fit Window to Columns and Edit Columns, and 𝕏's pages have their own search anyway.
        CommandGroup(replacing: .textEditing) { }

        CommandGroup(before: .toolbar) {
            Button("Zoom In") { deck.send(.zoomIn) }
                .keyboardShortcut("+")
                .disabled(!state.hasDeck || !state.canZoomIn)
            Button("Zoom Out") { deck.send(.zoomOut) }
                .keyboardShortcut("-")
                .disabled(!state.hasDeck || !state.canZoomOut)
            Button("Actual Size") { deck.send(.actualSize) }
                .keyboardShortcut("0")
                .disabled(!state.hasDeck)
            Divider()
            Button("Refresh All Columns") { deck.send(.refreshAll) }
                .keyboardShortcut("r")
                .disabled(!state.hasDeck)
            Button("Fit Window to Columns") { deck.send(.fitWindow) }
                .keyboardShortcut("f")
                .disabled(!state.hasDeck || !state.hasFixedColumnWidth)
            Divider()
            showUnreadCountsItem
            appearanceMenu
            skinMenu
            themeMenu
            accentMenu
            typographyMenu
            postFontMenu
            Divider()
        }

        CommandMenu("Columns") {
            // Every column; only the first nine have ⌘1…⌘9.
            ForEach(Array(state.columnTitles.enumerated()), id: \.offset) { index, title in
                columnItem(index: index, title: title)
            }
            Divider()
            Button("Next Column") { deck.send(.nextColumn) }
                .keyboardShortcut(.tab, modifiers: .control)
                .disabled(!state.isDeckShown || columnCount == 0)
            Button("Previous Column") { deck.send(.previousColumn) }
                .keyboardShortcut(.tab, modifiers: [.control, .shift])
                .disabled(!state.isDeckShown || columnCount == 0)
            Divider()
            Button("Back") { deck.send(.back) }
                .keyboardShortcut("[")
                .disabled(!hasActive || !state.canGoBack)
            Button("Reload Column") { deck.send(.reloadColumn) }
                .keyboardShortcut("r", modifiers: [.command, .shift])
                .disabled(!hasActive || !state.hasPage)
            Button("Rename…") { deck.send(.renameColumn) }
                .disabled(!hasActive)
            Menu("Width") {
                Button("Narrower") { deck.send(.narrowerColumn) }
                Button("Wider") { deck.send(.widerColumn) }
                Divider()
                Button("Reset Width") { deck.send(.resetWidth) }
                    .disabled(!state.activeHasWidth)
            }
            .disabled(!hasActive)
            autoRefreshMenu
                .disabled(!hasActive)
            Button("Scroll to Top") { deck.send(.scrollToTop) }
                .disabled(!hasActive || !state.hasPage)
            Button("Move Left") { deck.send(.moveLeft) }
                .keyboardShortcut(.leftArrow, modifiers: [.command, .option])
                .disabled(!hasActive || state.activeIndex == 0)
            Button("Move Right") { deck.send(.moveRight) }
                .keyboardShortcut(.rightArrow, modifiers: [.command, .option])
                .disabled(!hasActive || state.activeIndex == columnCount - 1)
            Button("Remove Column") { deck.send(.removeColumn) }
                .disabled(!hasActive || columnCount <= 1)
            Divider()
            Button("Go to Column or Search…") { deck.send(.goToColumnOrSearch) }
                .keyboardShortcut("k")
                .disabled(!state.isDeckShown)
            Button("Edit Columns…") { deck.send(.editColumns) }
                .keyboardShortcut("e")
                .disabled(!state.isDeckShown)
        }

        CommandGroup(replacing: .help) {
            Button("Keyboard Shortcuts") { deck.send(.showShortcuts) }
                .keyboardShortcut("/")
                .disabled(!state.isDeckShown)
            Button("XDeck Multi on GitHub") {
                NSWorkspace.shared.open(Self.gitHubUrl)
            }
        }
    }
}

extension DeckMenuCommands {
    private var showUnreadCountsItem: some View {
        let state = deck.state
        return Toggle("Show Unread Counts", isOn: Binding(
            get: { state.showsUnreadCounts },
            set: { deck.send(.setShowUnreadCounts($0)) }
        ))
        .disabled(!state.hasDeck)
    }

    private var appearanceMenu: some View {
        let state = deck.state
        return Menu("Appearance") {
            ForEach(AppearanceMode.allCases, id: \.self) { mode in
                Toggle(mode.title, isOn: Binding(
                    get: { state.appearanceMode == mode },
                    set: { _ in deck.send(.setAppearance(mode)) }
                ))
            }
        }
        .disabled(!state.hasDeck || state.isAppearanceUpdating || state.appearanceLockName != nil)
        .help(state.appearanceLockName.map { "Set by the \($0)" } ?? "")
    }

    private var themeMenu: some View {
        let state = deck.state
        return Menu("Theme") {
            skinDefaultItem(isOn: state.themeID == nil) { deck.send(.setTheme(nil)) }
            Divider()
            ForEach(DeckTheme.all) { theme in
                Toggle(theme.name, isOn: Binding(
                    get: { state.themeID == theme.id },
                    set: { _ in deck.send(.setTheme(theme.id)) }
                ))
            }
        }
        .disabled(!state.hasDeck)
    }

    /// Skin ▸: the skins, the current one's variants and extras, and Reset to Skin Defaults.
    private var skinMenu: some View {
        let state = deck.state
        let catalog = SkinCatalog.shared
        let skin = catalog.skin(state.skinID) ?? catalog.noneSkin
        return Menu("Skin") {
            ForEach(catalog.skins) { item in
                Toggle(item.name, isOn: Binding(
                    get: { state.skinID == item.id },
                    set: { _ in deck.send(.setSkin(item.id)) }
                ))
            }
            if skin.variants.count > 1 {
                Divider()
                ForEach(skin.variants) { variant in
                    Toggle(variant.name, isOn: Binding(
                        get: { state.variantID == variant.id },
                        set: { _ in deck.send(.setVariant(variant.id)) }
                    ))
                    .disabled(skin.followsAppearance && (state.isAppearanceUpdating || state.appearanceLockName != nil))
                }
            }
            if !skin.extras.isEmpty {
                Divider()
                ForEach(skin.extras, id: \.id) { extra in
                    Toggle(catalog.extras[extra.id]?.name ?? extra.id, isOn: Binding(
                        get: { state.extras[extra.id] ?? extra.isOn },
                        set: { deck.send(.setExtra(extra.id, $0)) }
                    ))
                }
            }
            Divider()
            Button("Reset to Skin Defaults") { deck.send(.resetSkin) }
                .disabled(!state.isCustomized)
        }
        .disabled(!state.hasDeck)
    }

    private func skinDefaultItem(isOn: Bool, action: @escaping () -> Void) -> some View {
        Toggle("Skin Default", isOn: Binding(get: { isOn }, set: { _ in action() }))
    }

    private var accentMenu: some View {
        let state = deck.state
        return Menu("Accent") {
            ForEach(DeckAccent.all) { accent in
                Toggle(accent.name, isOn: Binding(
                    get: { state.accentHex == accent.hex },
                    set: { _ in deck.send(.setAccent(accent.hex)) }
                ))
            }
        }
        .disabled(!state.hasDeck)
    }

    private var typographyMenu: some View {
        let state = deck.state
        return Menu("Typography") {
            skinDefaultItem(isOn: state.typographyID == nil) { deck.send(.setTypography(nil)) }
            Divider()
            ForEach(DeckTypography.all) { typography in
                Toggle(typography.name, isOn: Binding(
                    get: { state.typographyID == typography.id },
                    set: { _ in deck.send(.setTypography(typography.id)) }
                ))
            }
        }
        .disabled(!state.hasDeck)
    }

    private var postFontMenu: some View {
        let state = deck.state
        return Menu("Post Font") {
            skinDefaultItem(isOn: state.postFontID == nil) { deck.send(.setPostFont(nil)) }
            Divider()
            ForEach(PostFont.all) { font in
                Toggle(font.name, isOn: Binding(
                    get: { state.postFontID == font.id },
                    set: { _ in deck.send(.setPostFont(font.id)) }
                ))
            }
        }
        .disabled(!state.hasDeck)
    }

    /// Auto Refresh for the active column.
    private var autoRefreshMenu: some View {
        Menu("Auto Refresh") {
            autoRefreshItem("Off", refresh: nil)
            ForEach(AppConfig.Column.Refresh.allCases, id: \.self) { refresh in
                autoRefreshItem(refresh.title, refresh: refresh)
            }
        }
    }

    private func autoRefreshItem(_ title: String, refresh: AppConfig.Column.Refresh?) -> some View {
        let state = deck.state
        return Toggle(title, isOn: Binding(
            get: { state.activeRefresh == refresh },
            set: { _ in deck.send(.setAutoRefresh(refresh)) }
        ))
    }

    private func columnItem(index: Int, title: String) -> some View {
        let state = deck.state
        return Toggle(isOn: Binding(
            get: { state.activeIndex == index },
            set: { _ in deck.send(.goToColumn(index + 1)) }
        )) {
            Text("\(index + 1)  \(title)")
        }
        .modifier(ColumnNumberShortcut(number: index + 1))
        .disabled(!state.isDeckShown)
    }
}

/// ⌘1…⌘9 on the first nine columns of the Columns menu; none on the others.
private struct ColumnNumberShortcut: ViewModifier {
    let number: Int

    func body(content: Content) -> some View {
        if (1...9).contains(number) {
            content.keyboardShortcut(KeyEquivalent(Character(String(number))))
        } else {
            content
        }
    }
}

/// Shown when settings.json can't be read, with a way to go fix it.
struct ConfigErrorView: View {
    @AppStorage(SkinSettings.skinKey) private var skinID = "none"
    @AppStorage(SkinSettings.customKey) private var skinCustomJSON = "{}"

    var body: some View {
        let look = DeckLook.resolve(
            skinID: skinID, custom: SkinSettings.decode(skinCustomJSON), isDarkMode: AppearanceMode.systemIsDark)
        return content(look.typography)
    }

    private func content(_ typography: DeckTypography) -> some View {
        VStack(spacing: 12) {
            Image(systemName: "exclamationmark.triangle")
                .font(.system(size: 40))
                .foregroundColor(.orange)
            Text("Couldn't load settings.json")
                .font(typography.display(size: 17, fallback: .title2.bold()))
            Text("Check the file for a typo, or delete it and restart XDeck Multi to start over with the default columns.")
                .font(typography.text(size: 13, fallback: .body))
                .multilineTextAlignment(.center)
                .foregroundColor(.secondary)
                .frame(maxWidth: 380)
            Button("Open Settings Folder") {
                NSWorkspace.shared.open(AppConfig.configDirectoryUrl)
            }
            .keyboardShortcut(.defaultAction)
        }
        .padding(40)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}
