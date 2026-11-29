import SwiftUI

final class AppDelegate: NSObject, NSApplicationDelegate {
    // SwiftUI's WindowGroup persists the window frame to UserDefaults under an
    // auto-generated "NSWindow Frame ..." key and restores it on every launch, which
    // overrides `.defaultSize` and makes the configured columnWidth-based initial size
    // unreliable. Clearing it before the window is created keeps the initial size
    // deterministic and driven by the current config on every launch.
    func applicationWillFinishLaunching(_ notification: Notification) {
        // The deck is one window; macOS's tab bar would only take space above the columns.
        NSWindow.allowsAutomaticWindowTabbing = false
        let defaults = UserDefaults.standard
        for key in defaults.dictionaryRepresentation().keys where key.hasPrefix("NSWindow Frame ") {
            defaults.removeObject(forKey: key)
        }
    }

    // Without this, macOS restores the window frame from the previous launch, which
    // overrides `.defaultSize` and makes the configured columnWidth-based initial size unreliable.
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
        // rendered. ContentView resizes the window to fit the real rendered content width once
        // it's known, since the exact fit can't be computed in advance (WebView/scrollbar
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
        case newSearchColumn, editColumns, showShortcuts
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
        }

        CommandMenu("Columns") {
            ForEach(Array(state.columnTitles.prefix(9).enumerated()), id: \.offset) { index, title in
                Toggle(isOn: Binding(
                    get: { state.activeIndex == index },
                    set: { _ in deck.send(.goToColumn(index + 1)) }
                )) {
                    Text("\(index + 1)  \(title)")
                }
                .keyboardShortcut(KeyEquivalent(Character(String(index + 1))))
                .disabled(!state.isDeckShown)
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
            Button("New Search Column…") { deck.send(.newSearchColumn) }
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

/// Shown when settings.json can't be read, with a way to go fix it.
struct ConfigErrorView: View {
    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: "exclamationmark.triangle")
                .font(.system(size: 40))
                .foregroundColor(.orange)
            Text("Couldn't load settings.json")
                .font(.title2.bold())
            Text("Check the file for a typo, or delete it and restart XDeck Multi to start over with the default columns.")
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
