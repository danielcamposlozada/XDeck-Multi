import SwiftUI
import WebKit
import Combine

private struct ContentWidthPreferenceKey: PreferenceKey {
    static var defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = max(value, nextValue())
    }
}

/// Where the bottom toolbar's content sits in its scroll view: its leading edge (negative once
/// scrolled) and its width.
private struct ToolbarScrollMetrics: Equatable {
    var minX: CGFloat = 0
    var width: CGFloat = 0
}

private struct ToolbarScrollPreferenceKey: PreferenceKey {
    static var defaultValue = ToolbarScrollMetrics()
    static func reduce(value: inout ToolbarScrollMetrics, nextValue: () -> ToolbarScrollMetrics) {
        value = nextValue()
    }
}

/// The deck window's frame from the last launch, saved under its own key (SwiftUI's
/// "NSWindow Frame …" keys are cleared at launch, see `AppDelegate`).
enum WindowFrameStore {
    static let defaultsKey = "deckWindowFrame"
    /// How much of the saved frame must still be on a screen for it to be used.
    static let minimumVisibleSize = CGSize(width: 100, height: 100)

    /// The saved frame, if it's still on one of the current screens; else nil, and the window
    /// gets the default placement (and fits the columns, as on the first launch).
    static func usableSavedFrame() -> NSRect? {
        guard let string = UserDefaults.standard.string(forKey: defaultsKey) else { return nil }
        let frame = NSRectFromString(string)
        return isUsable(frame, on: NSScreen.screens.map(\.visibleFrame)) ? frame : nil
    }

    /// Whether the frame has a size and shows at least 100×100 on one of the screens.
    static func isUsable(_ frame: NSRect, on screenFrames: [NSRect]) -> Bool {
        guard frame.width > 0, frame.height > 0 else { return false }
        return screenFrames.contains { screen in
            let visible = screen.intersection(frame)
            return !visible.isNull && visible.width >= minimumVisibleSize.width
                && visible.height >= minimumVisibleSize.height
        }
    }

    static func save(_ frame: NSRect) {
        UserDefaults.standard.set(NSStringFromRect(frame), forKey: defaultsKey)
    }
}

/// Puts the window back where it was at the last launch (size, position and so screen), once,
/// and saves its frame whenever it moves or resizes (after a short pause) and when it closes.
private struct WindowFrameKeeper: NSViewRepresentable {
    let restoredFrame: NSRect?

    func makeNSView(context: Context) -> KeeperView {
        KeeperView(restoredFrame: restoredFrame)
    }

    func updateNSView(_ nsView: KeeperView, context: Context) {}

    final class KeeperView: NSView {
        private let restoredFrame: NSRect?
        private weak var observedWindow: NSWindow?
        private var observers: [NSObjectProtocol] = []
        private var pendingSave: DispatchWorkItem?

        init(restoredFrame: NSRect?) {
            self.restoredFrame = restoredFrame
            super.init(frame: .zero)
        }

        required init?(coder: NSCoder) {
            fatalError("init(coder:) has not been implemented")
        }

        deinit {
            observers.forEach(NotificationCenter.default.removeObserver)
        }

        override func viewDidMoveToWindow() {
            super.viewDidMoveToWindow()
            guard let window, observedWindow == nil else { return }
            observedWindow = window
            restore(in: window)
            observe(window)
        }

        private func restore(in window: NSWindow) {
            guard let frame = restoredFrame else { return }
            window.setFrame(frame, display: true)
            // Again once SwiftUI has placed the new window, which it may do after this.
            DispatchQueue.main.async {
                if window.frame != frame { window.setFrame(frame, display: true) }
            }
        }

        private func observe(_ window: NSWindow) {
            let center = NotificationCenter.default
            for name in [NSWindow.didMoveNotification, NSWindow.didResizeNotification] {
                observers.append(center.addObserver(forName: name, object: window, queue: .main) {
                    [weak self] _ in self?.scheduleSave()
                })
            }
            observers.append(center.addObserver(
                forName: NSWindow.willCloseNotification, object: window, queue: .main
            ) { [weak self] _ in
                self?.pendingSave?.cancel()
                self?.save()
            })
        }

        private func scheduleSave() {
            pendingSave?.cancel()
            let work = DispatchWorkItem { [weak self] in self?.save() }
            pendingSave = work
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5, execute: work)
        }

        private func save() {
            // Full screen is its own space; the frame to come back to is the one before it.
            guard let window = observedWindow, !window.styleMask.contains(.fullScreen) else { return }
            WindowFrameStore.save(window.frame)
        }
    }
}

/// Resizes the window's width to match the actual rendered content width: once automatically,
/// the first time it's known (only when there was no saved frame to restore), and again whenever `fitRequestToken` changes (the user pressing
/// ⌘F). The exact fit can't be computed in advance from config alone (WebView/scrollbar
/// rendering introduces small, hard-to-predict width differences), so this measures the real
/// layout instead.
private struct WindowWidthFitter: NSViewRepresentable {
    let contentWidth: CGFloat
    @Binding var hasFit: Bool
    let fitRequestToken: Int

    func makeNSView(context: Context) -> NSView {
        NSView(frame: .zero)
    }

    func updateNSView(_ nsView: NSView, context: Context) {
        guard contentWidth > 0, let window = nsView.window else { return }
        let isManualRequest = fitRequestToken != context.coordinator.lastHandledFitRequestToken
        guard !hasFit || isManualRequest else { return }
        context.coordinator.lastHandledFitRequestToken = fitRequestToken

        let maxWidth = (window.screen ?? NSScreen.main)?.visibleFrame.width ?? contentWidth
        let targetWidth = min(contentWidth, maxWidth)
        DispatchQueue.main.async {
            var frame = window.frame
            frame.size.width = targetWidth
            window.setFrame(frame, display: true)
            hasFit = true
        }
    }

    func makeCoordinator() -> Coordinator { Coordinator() }

    class Coordinator {
        var lastHandledFitRequestToken = 0
    }
}

struct ContentView: View {
    @State var appConfig: AppConfig

    @AppStorage("pageZoom") var pageZoom: Double = 1
    @AppStorage("isDarkMode") var isDarkMode: Bool = false
    @AppStorage("hideAds") var hideAds: Bool = false
    /// Light, Dark or Match System; set in `init` (see `AppearanceMode.saved`).
    @AppStorage(AppearanceMode.storageKey) var appearanceMode: AppearanceMode = .system
    /// Whether the title bars show each account's unread count, and the Dock their sum.
    @AppStorage("showUnreadCounts") var showUnreadCounts: Bool = true
    /// The theme's id (see `DeckTheme`); 𝕏 Default unless one was chosen.
    /// The skin (shared/skins.json) and what the user changed in each skin (a JSON object).
    @AppStorage(SkinSettings.skinKey) var skinID: String = "none"
    @AppStorage(SkinSettings.customKey) var skinCustomJSON: String = "{}"
    /// Bumped when macOS's Reduce Motion, Increase Contrast or Reduce Transparency change.
    @State private var accessibilityDisplayToken = 0
    @State var isShowingAlert: Bool = false
    @State var alertMessage: String? = nil
    @State var backgroundColor: Color = .white

    @State var refreshSwitch: Bool = false
    /// Columns that moved on from their own page (a search, a post…) and show a Back button.
    @State private var columnsThatCanGoBack: Set<UUID> = []
    @State private var columnNavigation: [UUID: ColumnNavigation] = [:]
    @State private var columnNavigationToken = 0
    /// Columns whose page is loading (not 𝕏's in-page navigations), shown as a bar on the title bar.
    @State private var loadingColumnIDs: Set<UUID> = []
    /// Why a column's page failed to load, until it loads again.
    @State private var columnLoadErrors: [UUID: String] = [:]
    /// Columns whose page process died again soon after reloading on its own; they show a card
    /// with Reload until their page is opened again.
    @State private var stoppedColumnIDs: Set<UUID> = []
    /// When each column last reloaded on its own after its page process died.
    @State private var lastAutoRecovery: [UUID: Date] = [:]
    /// The column ⌘1…⌘9 last asked to bring into view, and a token so asking again still scrolls.
    @State private var columnScrollRequest: ColumnNavigation? = nil
    @State private var scrollRequestColumnID: UUID? = nil
    /// The column whose title bar briefly lights up after ⌘1…⌘9.
    @State private var flashingColumnID: UUID? = nil
    @State private var flashToken = 0
    /// The column the column commands (⌘[, ⇧⌘R, ⌥⌘←…) act on: the one last clicked into, focused,
    /// moved or gone to. Nil means the first column.
    @State private var activeColumnID: UUID? = nil
    @State var scriptExecutionRequest: String? = nil
    @State var scriptExecutionToken: Int = 0
    @State var isDarkModeUpdating: Bool = false
    /// Bumped to restart the 2-second wait before following a change of the system's appearance.
    @State private var appearanceCheckToken = 0
    /// Whether the pending wait was started only by pages reporting their theme (nil: none pending).
    @State private var pendingAppearanceCheckIsFromPage: Bool? = nil
    /// When a page's theme last made Match System switch the pages back, so a page that won't
    /// switch can't make them reload over and over.
    @State private var lastPageAppearanceCorrection: Date? = nil
    /// The latest title of each column's page.
    @State private var pageTitles: [UUID: String] = [:]
    /// Each account's unread count (by account key), from the latest title of any of its columns.
    @State private var unreadCounts: [String: UnreadCount] = [:]
    /// The pending timer of each column that refreshes on its own.
    @State private var refreshTimers: [UUID: AutoRefreshTimer] = [:]
    @State private var refreshTimerToken = 0

    @State var webViewMessage: String? = nil
    @State var loginViewMessage: String? = nil
    @State var expandedColumnID: UUID? = nil
    @State var isShowingColumnsSheet = false
    @State private var isShowingShortcuts = false
    @State private var isShowingSkins = false
    @State private var isShowingReplies = false
    /// The Replies sheet's threads, posts and searches (replies.json).
    @StateObject private var replyTray = ReplyTray()
    /// The column whose Rename sheet is open.
    @State private var renamingColumn: AppConfig.Column? = nil
    /// Whether the Go to Column or Search sheet (⌘K) is open.
    @State private var isShowingQuickSearch = false
    /// The last column taken out with Remove Column, which the toast above the toolbar can put back.
    @State private var removedColumn: RemovedColumn? = nil
    /// Bumped to cancel the toast's pending timeout (a new removal, Undo, hovering it).
    @State private var undoToastToken = 0
    @State private var undoToastDeadline = Date()
    /// The time the toast had left when the pointer came over it.
    @State private var undoToastRemaining: TimeInterval = 0
    /// The column being dragged by its title bar. While it moves, the others slide out of its way.
    @State var draggingColumnID: UUID? = nil
    /// How far the dragged column sits from its current slot, so it stays under the cursor.
    @State var dragOffset: CGFloat = 0
    /// Width of the slots the dragged column has passed, subtracted from the cursor's travel.
    @State var dragShift: CGFloat = 0
    /// The column order when the drag began. Which columns show 𝕏's side navigation comes from it
    /// until the drop, so widths don't jump while the user is still moving things.
    @State var columnsAtDragStart: [AppConfig.Column]? = nil
    /// The column being resized by dragging the edge on its right, while the drag lasts.
    @State private var columnResize: ColumnResize? = nil
    /// Width of the columns area, for the width commands (Wider, Narrower) outside the layout.
    @State private var columnsAreaWidth: CGFloat = 0
    /// Video downloads of this session, by video address, newest last.
    @State var videoDownloads: [VideoDownload] = []
    /// Bumped whenever a download moves on, so the pages' download buttons update.
    @State var downloadStatesToken = 0
    /// The last finished download stays in the toolbar for a while.
    @State var finishedDownloadID: UUID? = nil

    @State var measuredContentWidth: CGFloat = 0
    /// The bottom toolbar's scroll position, to fade the edge that hides more controls.
    @State private var toolbarScroll = ToolbarScrollMetrics()
    /// Starts as true when the window got its frame back from the last launch: it fits the
    /// columns on its own only on the first launch, then only when asked (⌘F).
    @State var hasFitWindowToContent: Bool
    @State var fitWindowRequestToken = 0

    @State var homeUrl: URL = URL(string: "https://x.com/home")!
    @State var notificationsUrl: URL = URL(string: "https://x.com/notifications")!
    /// Profile URL of each signed-in account, keyed by account key ("" is the default session).
    @State var profileUrls: [String: URL] = [:]
    /// Accounts the user chose not to sign in to yet; their columns show 𝕏's own login page.
    @State var skippedAccountKeys: Set<String> = []
    /// Set once the active column from the last launch has been brought into view.
    @State private var hasRevealedActiveColumn = false
    /// Whether the next scroll to `scrollRequestColumnID` jumps there instead of animating.
    @State private var columnScrollIsInstant = false
    /// The active column's place in the row, saved so the next launch starts on it.
    @AppStorage(ContentView.activeColumnIndexKey) private var savedActiveColumnIndex = 0
    /// Set once the deck first shows. A sign-in started from the deck afterwards covers the columns
    /// instead of replacing them, so their pages stay open.
    @State private var hasShownDeck = false
    /// The launch screen (SplashView) has gone for good; sign-ins started from the deck don't bring it back.
    @State private var isLaunchSplashDone = false
    /// The launch screen has been up long enough not to flash.
    @State private var hasSplashMinimumElapsed = false
    /// The account whose login page turned out to need the user; the launch screen steps aside for it.
    @State private var revealedLoginAccountKey: String? = nil

    @Environment(\.openURL) private var openURL
    /// The menu bar's commands (XDeckApp), which this view keeps up to date and carries out.
    @EnvironmentObject private var deckCommands: DeckCommands

    private static let sideHeaderWidth: CGFloat = AppConfig.sideHeaderWidth
    private static let titleBarHeight: CGFloat = 30
    /// The invisible strip on a column's right edge that resizes it, centered on the border.
    private static let resizeHandleWidth: CGFloat = 8
    /// How much Wider and Narrower change a column, at 100% zoom.
    private static let widthStep: CGFloat = 40
    /// How close (on screen) a dragged edge has to come to the default width to snap to it.
    private static let resizeSnapDistance: CGFloat = 8
    private static let toolbarScrollSpace = "toolbarScroll"
    private static let toolbarFadeWidth: CGFloat = 24
    /// 𝕏's Explore page, which has the search box at the top.
    private static let searchUrl = URL(string: "https://x.com/explore")!
    // Covers the reload plus the theme-color stabilization debounce in findThemeColor; acts as a
    // fallback in case the confirmation message from the page never arrives.
    private static let darkModeUpdateTimeout: TimeInterval = 5
    private static func defaultBackgroundColor(isDarkMode: Bool) -> Color {
        isDarkMode ? Color(hex: "#17202A") : Color(hex: "#FFFFFF")
    }
    /// White, or a light theme's background (Sepia, Solarized Light).
    private static func isLight(_ backgroundColor: Color) -> Bool {
        backgroundColor == Color.white || backgroundColor.relativeLuminance > 0.5
    }
    private static func borderColor(for backgroundColor: Color) -> Color {
        isLight(backgroundColor) ? Color(hex: "#EFF3F4") : Color(hex: "#38444D")
    }
    private static func textColor(for backgroundColor: Color) -> Color {
        isLight(backgroundColor) ? Color(hex: "#536471") : Color(hex: "#8b98a5")
    }
    private static func setNightModeCookieScript(isDarkMode: Bool) -> String {
        return """
                document.cookie = "night_mode=\(isDarkMode ? 1 : 0); domain=.x.com; path=/";
                location.reload();
            """
    }

    private static let activeColumnIndexKey = "activeColumnIndex"
    /// Read once per launch, before the window shows: the frame to put the window back to.
    private static let launchWindowFrame = WindowFrameStore.usableSavedFrame()

    init(appConfig: AppConfig) {
        _appConfig = State(initialValue: appConfig)
        _hasFitWindowToContent = State(initialValue: Self.launchWindowFrame != nil)
        _activeColumnID = State(initialValue: Self.savedActiveColumnID(in: appConfig.columns))
        _appearanceMode = AppStorage(wrappedValue: AppearanceMode.saved(), AppearanceMode.storageKey)
    }

    /// The column at the saved active index, kept within the columns there are now.
    private static func savedActiveColumnID(in columns: [AppConfig.Column]) -> UUID? {
        guard !columns.isEmpty else { return nil }
        let saved = UserDefaults.standard.integer(forKey: activeColumnIndexKey)
        return columns[min(max(saved, 0), columns.count - 1)].id
    }

    /// Once the deck first shows: scrolls the active column from the last launch into view, with
    /// no flash and without giving it the keyboard.
    private func revealActiveColumnAtLaunch() {
        guard !hasRevealedActiveColumn else { return }
        hasRevealedActiveColumn = true
        guard let column = activeColumn, column.id != appConfig.columns.first?.id else { return }
        // Once the columns are laid out at their widths.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
            columnNavigationToken += 1
            columnScrollIsInstant = true
            scrollRequestColumnID = column.id
            columnScrollRequest = ColumnNavigation(action: .focus, token: columnNavigationToken)
        }
    }

    /// Saves the columns edited in the Columns sheet and shows them right away, without a restart.
    private func applyColumns(_ columns: [AppConfig.Column]) {
        do {
            try AppConfig.saveColumns(columns)
        } catch {
            alertMessage = "Couldn't save settings.json. The new columns will be lost when the app quits."
        }
        expandedColumnID = nil
        // A removed active column hands over to its right neighbor, else its left one.
        if let activeID = activeColumnID, !columns.contains(where: { $0.id == activeID }),
           let oldIndex = appConfig.columns.firstIndex(where: { $0.id == activeID }) {
            let remaining = Set(columns.map(\.id))
            let old = appConfig.columns
            let neighbor = old[(oldIndex + 1)...].first { remaining.contains($0.id) }
                ?? old[..<oldIndex].last { remaining.contains($0.id) }
            activeColumnID = neighbor?.id
        }
        // The window stays as the user left it; Fit Window (⌘F) fits it to the new columns.
        appConfig.columns = columns
    }

    private static let zoomRange: ClosedRange<Double> = 0.5...2.5
    private static let zoomStep: Double = 0.1

    private func zoom(by delta: Double) {
        let zoomed = ((pageZoom + delta) * 10).rounded() / 10
        pageZoom = min(max(zoomed, Self.zoomRange.lowerBound), Self.zoomRange.upperBound)
    }

    private func openSettingsFolder() {
        NSWorkspace.shared.open(AppConfig.configDirectoryUrl)
    }

    private func updateDownload(_ id: UUID, _ change: (inout VideoDownload) -> Void) {
        guard let index = videoDownloads.firstIndex(where: { $0.id == id }) else { return }
        change(&videoDownloads[index])
        downloadStatesToken += 1
    }

    /// The JavaScript that tells every page's download buttons how each download is going.
    private var downloadStatesScript: String {
        var states: [String: [String: Any]] = [:]
        for download in videoDownloads {
            var state: [String: Any] = ["state": download.state.rawValue]
            if let fraction = download.fraction { state["fraction"] = fraction }
            states[download.url.absoluteString] = state
        }
        let json = (try? JSONSerialization.data(withJSONObject: states))
            .flatMap { String(data: $0, encoding: .utf8) } ?? "{}"
        return "window.__xdeckDownloadStates && window.__xdeckDownloadStates(\(json));"
    }

    /// Saves a video a column's download button asked for to the Downloads folder.
    private func startVideoDownload(_ body: String) {
        guard let (url, name) = VideoDownloader.request(from: body),
              !videoDownloads.contains(where: { $0.url == url && $0.state == .downloading })
        else { return }
        // A finished or failed earlier try of the same video starts over.
        videoDownloads.removeAll { $0.url == url }
        let download = VideoDownload(url: url, fileName: name + ".mp4")
        videoDownloads.append(download)
        downloadStatesToken += 1
        let id = download.id
        Task {
            do {
                let file = try await VideoDownloader.download(url, baseName: name) { completed, total in
                    DispatchQueue.main.async {
                        updateDownload(id) { item in
                            item.completedBytes = completed
                            item.totalBytes = total
                        }
                    }
                }
                await MainActor.run {
                    updateDownload(id) { item in
                        item.state = .done
                        item.fileURL = file
                        item.fileName = file.lastPathComponent
                    }
                    finishedDownload(id, file: file)
                }
            } catch {
                await MainActor.run {
                    updateDownload(id) { $0.state = .failed }
                    finishedDownload(id, file: nil)
                }
            }
        }
    }

    /// Keeps the result in the toolbar for a while and lets macOS show it too.
    private func finishedDownload(_ id: UUID, file: URL?) {
        finishedDownloadID = id
        DispatchQueue.main.asyncAfter(deadline: .now() + 10) {
            if finishedDownloadID == id { finishedDownloadID = nil }
        }
        if let file {
            // Makes the Downloads stack in the Dock bounce, as browsers do.
            DistributedNotificationCenter.default().post(
                name: Notification.Name("com.apple.DownloadFileFinished"), object: file.path(percentEncoded: false))
        }
        if !NSApp.isActive {
            NSApp.requestUserAttention(.informationalRequest)
        }
    }

    /// Progress of the downloads still running, or the last one that finished.
    @ViewBuilder
    private var downloadNoticeView: some View {
        let active = videoDownloads.filter { $0.state == .downloading }
        let finished = finishedDownloadID.flatMap { id in videoDownloads.first { $0.id == id } }
        if !active.isEmpty {
            let fraction = VideoDownload.combinedFraction(of: active)
            HStack(spacing: 8) {
                Image(systemName: "arrow.down.circle")
                    .foregroundColor(deckAccentText)
                VStack(alignment: .leading, spacing: 3) {
                    Text(active.count == 1 ? "Downloading \(active[0].fileName)" : "Downloading \(active.count) videos")
                        .lineLimit(1)
                        .truncationMode(.middle)
                    if !look.isNone {
                        SkinProgressBar(fraction: fraction)
                    } else if let fraction {
                        ProgressView(value: fraction)
                            .progressViewStyle(.linear)
                            .tint(deckAccentText)
                    } else {
                        ProgressView()
                            .progressViewStyle(.linear)
                            .tint(deckAccentText)
                    }
                }
                .frame(width: 200)
                Text(VideoDownload.progressText(of: active))
                    .font(typography.numeric(size: 13))
                    .foregroundColor(Self.textColor(for: backgroundColor))
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(
                look.string("toolbar.readout") == "plate"
                    ? Capsule().fill(look.glassColor("plate") ?? .clear) : Capsule().fill(deckAccent.opacity(0.14)))
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Downloading. \(VideoDownload.progressText(of: active))")
        } else if let finished {
            HStack(spacing: 8) {
                Image(systemName: finished.state == .done ? "checkmark.circle.fill" : "exclamationmark.triangle.fill")
                    .foregroundColor(finished.state == .done ? .green : .orange)
                Text(finished.state == .done ? "Saved to Downloads" : "Couldn't download the video")
                    .lineLimit(1)
                Text(finished.state == .done ? finished.fileName : "Click its button to try again")
                    .foregroundColor(Self.textColor(for: backgroundColor))
                    .lineLimit(1)
                    .truncationMode(.middle)
                    .frame(maxWidth: 240)
                if let file = finished.fileURL {
                    Button("Show in Finder") {
                        NSWorkspace.shared.activateFileViewerSelecting([file])
                    }
                    .buttonStyle(.link)
                }
                Button {
                    finishedDownloadID = nil
                } label: {
                    Image(systemName: "xmark")
                        .font(.system(size: 10, weight: .bold))
                }
                .buttonStyle(.plain)
                .help("Dismiss")
                .accessibilityLabel("Dismiss")
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(Capsule().fill((finished.state == .done ? Color.green : Color.orange).opacity(0.14)))
            .accessibilityElement(children: .contain)
        }
    }

    /// The bottom toolbar, in its own horizontal scroll view (its natural width can be wider than
    /// the window).
    private func toolbarRow(width: CGFloat) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 14) {
                Button {
                    isShowingColumnsSheet = true
                } label: {
                    Label("Columns", systemImage: "plus.rectangle.on.rectangle")
                        .padding(.horizontal, 10)
                        .padding(.vertical, 5)
                        .background(toolbarCapsule)
                }
                .buttonStyle(.plain)
                .help("Add, remove or reorder columns")

                Button {
                    isShowingReplies = true
                } label: {
                    HStack(spacing: 6) {
                        Label("Reply Later", systemImage: "text.bubble")
                        if replyTray.count > 0 {
                            Text("\(replyTray.count)")
                                .font(typography.numeric(size: 11))
                                .foregroundColor(deckAccentText)
                        }
                    }
                    .padding(.horizontal, 10)
                    .padding(.vertical, 5)
                    .background(toolbarCapsule)
                }
                .buttonStyle(.plain)
                .help("The posts you’re going to answer, and your own drafts")

                toolbarDivider

                HideAdsToggle(isOn: $hideAds) { Text("Hide Ads") }
                    .help("Hide promoted posts in every column")
                    .onChange(of: hideAds) { newValue in
                        scriptExecutionRequest = newValue
                            ? WebViewConfigurations.hideAds
                            : WebViewConfigurations.showAds
                        scriptExecutionToken += 1
                    }
                AppearanceToggle(isOn: appearanceSwitchBinding) { }
                    .accessibilityLabel("Dark Mode")
                    .help(appearanceSwitchHelp)
                    .contextMenu { appearanceMenuItems() }
                    .disabled(isDarkModeUpdating || appearanceLockName != nil)
                    .onChange(of: isDarkMode) { newValue in
                        applyDarkMode(newValue)
                    }
                ToolbarIconButton(systemImage: "paintpalette", help: "Skins") {
                    isShowingSkins = true
                }

                toolbarDivider

                // Zoom: out, current level (click to reset), in.
                HStack(spacing: 2) {
                    ToolbarIconButton(systemImage: "minus", help: "Zoom Out (⌘-)") {
                        zoom(by: -Self.zoomStep)
                    }
                    .disabled(pageZoom <= Self.zoomRange.lowerBound)
                    Button {
                        pageZoom = 1
                    } label: {
                        Text("\(Int((pageZoom * 100).rounded()))%")
                            .font(typography.numeric(size: 13))
                            .frame(minWidth: 42)
                            .background(toolbarReadoutPlate)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .help("Reset Zoom (⌘0)")
                    .accessibilityLabel("Zoom \(Int((pageZoom * 100).rounded())) percent. Reset zoom")
                    ToolbarIconButton(systemImage: "plus", help: "Zoom In (⌘+)") {
                        zoom(by: Self.zoomStep)
                    }
                    .disabled(pageZoom >= Self.zoomRange.upperBound)
                }
                ToolbarIconButton(systemImage: "arrow.clockwise", help: "Refresh All Columns (⌘R)") {
                    refreshSwitch.toggle()
                }
                if isWindowFittingEnabled {
                    ToolbarIconButton(
                        systemImage: "arrow.left.and.right.square", help: "Fit Window to Columns (⌘F)"
                    ) {
                        fitWindowRequestToken += 1
                    }
                }
                ToolbarIconButton(
                    systemImage: "gearshape",
                    help: "Open Settings Folder (⌘,) — edit settings.json, then restart"
                ) {
                    openSettingsFolder()
                }
                ToolbarIconButton(systemImage: "questionmark.circle", help: "Keyboard Shortcuts (⌘/)") {
                    isShowingShortcuts.toggle()
                }
                .popover(isPresented: $isShowingShortcuts, arrowEdge: .top) {
                    KeyboardShortcutsView(showsFitWindow: isWindowFittingEnabled)
                        .environment(\.deckTypography, typography)
                        .environment(\.deckSkin, look)
                        .skinSheet()
                }

                toolbarDivider

                HStack(spacing: 8) {
                    Button {
                        openURL(URL(string: "https://github.com/danielcamposlozada/XDeck-Multi")!)
                    } label: {
                        GitHubIcon()
                            .foregroundColor(toolbarForeground)
                            .frame(width: 18, height: 18)
                    }
                    .buttonStyle(.plain)
                    .help("XDeck Multi on GitHub")
                    .accessibilityLabel("XDeck Multi on GitHub")
                    .onHover { inside in
                        (inside ? NSCursor.pointingHand : NSCursor.arrow).set()
                    }
                    UpdateButton()
                }

                // Last, at the trailing edge, so the controls never shift
                // when a download starts or ends.
                Spacer(minLength: 0)
                downloadNoticeView
            }
            .font(toolbarFont)
            .foregroundColor(toolbarForeground)
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            .frame(minWidth: width, alignment: .leading)
            .background(toolbarBackground)
            .overlay(alignment: .top) { toolbarTopRule }
            .background(
                GeometryReader { toolbarGeometry in
                    Color.clear.preference(
                        key: ToolbarScrollPreferenceKey.self,
                        value: ToolbarScrollMetrics(
                            minX: toolbarGeometry.frame(in: .named(Self.toolbarScrollSpace)).minX,
                            width: toolbarGeometry.size.width))
                }
            )
        }
        .coordinateSpace(name: Self.toolbarScrollSpace)
        .onPreferenceChange(ToolbarScrollPreferenceKey.self) { toolbarScroll = $0 }
        // When the toolbar is wider than the window, the edge that hides more
        // controls fades out, so it's clear it scrolls.
        .overlay(alignment: .leading) {
            if toolbarScroll.minX < -1 {
                toolbarFade(towards: .leading)
            }
        }
        .overlay(alignment: .trailing) {
            if toolbarScroll.minX + toolbarScroll.width > width + 1 {
                toolbarFade(towards: .trailing)
            }
        }
    }

    /// A strip fading from clear to the toolbar's background at one edge (below its top border).
    private func toolbarFade(towards edge: HorizontalEdge) -> some View {
        let color = look.isNone ? backgroundColor : (look.paint("toolbar.fill")?.mainColor ?? toolbarOpaqueColor)
        return LinearGradient(
            colors: [color.opacity(0), color],
            startPoint: edge == .leading ? .trailing : .leading,
            endPoint: edge == .leading ? .leading : .trailing)
            .frame(width: Self.toolbarFadeWidth)
            .padding(.top, 1)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }

    private var toolbarDivider: some View {
        Rectangle()
            .fill(look.isNone ? Self.borderColor(for: backgroundColor) : (look.ruleColor("rule.color") ?? .clear))
            .frame(width: 1, height: 18)
    }

    /// The toolbar's text and icons (`toolbar.fg`; Slab's toolbar is a white slab with black icons).
    private var toolbarForeground: Color {
        look.isNone ? Self.textColor(for: backgroundColor) : (look.color("toolbar.fg") ?? look.hexColor("text"))
    }

    private var toolbarFont: Font {
        look.isNone ? .system(size: 13) : typography.control(size: 13, fallback: .system(size: 13))
    }

    /// What the toolbar's fade ends in under a glass bar (the opaque gradient's middle).
    private var toolbarOpaqueColor: Color { look.glassStops("barOpaque").dropFirst().first?.color ?? look.bg }

    @ViewBuilder
    private var toolbarBackground: some View {
        if !look.isNone {
            ZStack {
                SkinFill(paint: look.paint("toolbar.fill"))
                SkinTexture(name: look.string("toolbar.texture"))
            }
            .accessibilityHidden(true)
        }
    }

    @ViewBuilder
    private var toolbarTopRule: some View {
        if look.isNone {
            Rectangle().frame(height: 1).foregroundColor(Self.borderColor(for: backgroundColor))
        } else {
            Rectangle()
                .fill(look.ruleColor("toolbar.ruleColor") ?? .clear)
                .frame(height: look.number("toolbar.ruleWidth", 1))
        }
    }

    /// The Columns button's capsule.
    @ViewBuilder
    private var toolbarCapsule: some View {
        if look.isNone {
            Capsule().fill(Self.textColor(for: backgroundColor).opacity(0.14))
        } else {
            RoundedRectangle(cornerRadius: min(look.controlRadius, 14)).fill(toolbarForeground.opacity(0.14))
        }
    }

    /// Glasshouse: the zoom level and download text sit in a sunken capsule (`toolbar.readout`).
    @ViewBuilder
    private var toolbarReadoutPlate: some View {
        if look.string("toolbar.readout") == "plate" {
            Capsule()
                .fill(look.glassColor("plate") ?? .clear)
                .overlay(Capsule().strokeBorder(Color.black.opacity(0.25), lineWidth: 1).blur(radius: 1).clipShape(Capsule()))
                .padding(.vertical, -3)
                .accessibilityHidden(true)
        }
    }

    /// Behind the deck: its background, or Glasshouse's aurora, which only shows through the bars
    /// (the web views are opaque and nothing is drawn over them).
    @ViewBuilder
    private var deckBackground: some View {
        if look.hasGlass {
            AuroraView(aurora: look.glass["aurora"])
                .overlay(backgroundColor.opacity(look.increaseContrast ? 1 : 0))
                .accessibilityHidden(true)
        } else {
            backgroundColor
                .overlay {
                    // The gutters between columns show the paper too.
                    if look.showsGrain { PaperGrain() }
                }
        }
    }

    /// Spring used when columns slide; none when the user asked macOS to reduce motion.
    private var reorderAnimation: Animation? {
        NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
            ? nil : .spring(response: 0.3, dampingFraction: 0.82)
    }

    /// The room a column takes in the row: its own width (dragged, or narrow, normal or wide) plus the side
    /// header when it shows 𝕏's navigation.
    private func slotWidth(of column: AppConfig.Column, columnWidths: [UUID: CGFloat]) -> CGFloat {
        let columnWidth = columnWidths[column.id] ?? 0
        return sideHeaderColumnIDs.contains(column.id) ? columnWidth + Self.sideHeaderWidth : columnWidth
    }

    /// Moves the dragged column with the cursor and swaps it with a neighbor once it passes that
    /// neighbor's middle, so the order changes live while the user drags. The columns can have
    /// different widths: each swap moves the dragged column's slot by the width of the one it passed.
    private func updateColumnDrag(
        _ column: AppConfig.Column, translation: CGFloat, columnWidths: [UUID: CGFloat]
    ) {
        if draggingColumnID == nil {
            // Not while a photo or video fills the window, nor while the last drop is still settling.
            guard expandedColumnID == nil, columnsAtDragStart == nil else { return }
            columnsAtDragStart = appConfig.columns
            draggingColumnID = column.id
            activeColumnID = column.id
            dragShift = 0
        }
        guard draggingColumnID == column.id else { return }
        NSCursor.closedHand.set()

        var offset = translation - dragShift
        while let index = appConfig.columns.firstIndex(where: { $0.id == column.id }) {
            let neighborIndex = offset > 0 ? index + 1 : index - 1
            guard appConfig.columns.indices.contains(neighborIndex) else { break }
            let neighborWidth = slotWidth(of: appConfig.columns[neighborIndex], columnWidths: columnWidths)
            guard abs(offset) > neighborWidth / 2 else { break }
            withAnimation(reorderAnimation) {
                appConfig.columns.swapAt(index, neighborIndex)
            }
            dragShift += offset > 0 ? neighborWidth : -neighborWidth
            offset = translation - dragShift
            NSHapticFeedbackManager.defaultPerformer.perform(.alignment, performanceTime: .now)
        }
        dragOffset = offset
    }

    /// Lets the column settle into its slot, then saves the new order.
    private func endColumnDrag(_ column: AppConfig.Column) {
        guard draggingColumnID == column.id else { return }
        let didChangeOrder = columnsAtDragStart?.map(\.id) != appConfig.columns.map(\.id)
        withAnimation(reorderAnimation) {
            draggingColumnID = nil
            dragOffset = 0
        }
        dragShift = 0
        NSCursor.openHand.set()
        // The side navigation moves to its new column after the settle animation, in place.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
            columnsAtDragStart = nil
            if didChangeOrder {
                applyColumns(appConfig.columns)
            }
        }
    }

    /// Keyboard, VoiceOver and right-click alternative to dragging: moves a column one place over.
    private func moveColumn(_ column: AppConfig.Column, by delta: Int) {
        guard draggingColumnID == nil,
              let index = appConfig.columns.firstIndex(where: { $0.id == column.id }),
              appConfig.columns.indices.contains(index + delta) else { return }
        var columns = appConfig.columns
        columns.swapAt(index, index + delta)
        withAnimation(reorderAnimation) {
            applyColumns(columns)
        }
    }

    /// Removes a column right away and saves; the other columns keep their pages. A toast offers
    /// to put it back for a few seconds.
    private func removeColumn(_ column: AppConfig.Column) {
        guard draggingColumnID == nil, appConfig.columns.count > 1,
              let index = appConfig.columns.firstIndex(where: { $0.id == column.id }) else { return }
        // As it is now (its title or width may have changed since the menu was built).
        let removed = RemovedColumn(column: appConfig.columns[index], index: index)
        loadingColumnIDs.remove(column.id)
        columnLoadErrors[column.id] = nil
        stoppedColumnIDs.remove(column.id)
        lastAutoRecovery[column.id] = nil
        columnsThatCanGoBack.remove(column.id)
        columnNavigation[column.id] = nil
        withAnimation(reorderAnimation) {
            applyColumns(appConfig.columns.filter { $0.id != column.id })
        }
        showUndoToast(for: removed)
    }

    private static let undoToastDuration: TimeInterval = 8

    /// The toast slides up from the toolbar; with reduced motion it just appears and disappears.
    private var undoToastAnimation: Animation? {
        NSWorkspace.shared.accessibilityDisplayShouldReduceMotion ? nil : .easeOut(duration: 0.2)
    }

    /// Shows the toast for the latest removal, replacing an earlier one, and tells VoiceOver.
    private func showUndoToast(for removed: RemovedColumn) {
        withAnimation(undoToastAnimation) {
            removedColumn = removed
        }
        scheduleUndoToastTimeout(after: Self.undoToastDuration)
        let announcement = "Removed “\(removed.column.displayTitle)”. Undo is available."
        NSAccessibility.post(
            element: NSApp.mainWindow ?? NSApp as Any, notification: .announcementRequested,
            userInfo: [
                .announcement: announcement,
                .priority: NSAccessibilityPriorityLevel.high.rawValue,
            ])
    }

    private func scheduleUndoToastTimeout(after seconds: TimeInterval) {
        undoToastToken += 1
        let token = undoToastToken
        undoToastDeadline = Date().addingTimeInterval(seconds)
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) {
            if undoToastToken == token { hideUndoToast() }
        }
    }

    /// Hovering the toast stops its clock; leaving it starts the rest of the time.
    private func pauseUndoToast(_ isHovering: Bool) {
        guard removedColumn != nil else { return }
        if isHovering {
            undoToastRemaining = max(undoToastDeadline.timeIntervalSinceNow, 0)
            undoToastToken += 1
        } else {
            scheduleUndoToastTimeout(after: max(undoToastRemaining, 1))
        }
    }

    private func hideUndoToast() {
        undoToastToken += 1
        guard removedColumn != nil else { return }
        withAnimation(undoToastAnimation) {
            removedColumn = nil
        }
    }

    /// Puts the last removed column back where it was, with all its settings, saves and goes to it.
    /// Its page loads anew; the other columns keep theirs.
    private func undoRemoveColumn() {
        guard let removed = removedColumn, draggingColumnID == nil else { return }
        hideUndoToast()
        var columns = appConfig.columns
        guard !columns.contains(where: { $0.id == removed.column.id }) else { return }
        columns.insert(removed.column, at: min(removed.index, columns.count))
        withAnimation(reorderAnimation) {
            applyColumns(columns)
        }
        activeColumnID = removed.column.id
        // Once its web view exists, so it can take the keyboard.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
            goToColumn(removed.column)
        }
    }

    /// ⌘1…⌘9: brings column N into view, gives its page the keyboard and flashes its title bar,
    /// so it's clear where the typing goes.
    private func goToColumn(_ number: Int) {
        guard appConfig.columns.indices.contains(number - 1) else { return }
        goToColumn(appConfig.columns[number - 1])
    }

    /// Makes the column active, brings it into view and gives its page the keyboard; with `flash`,
    /// its title bar lights up too (⌘1…⌘9, ⌃Tab).
    private func goToColumn(_ column: AppConfig.Column, flash: Bool = true) {
        guard pendingLoginAccountKey == nil, draggingColumnID == nil else { return }
        // While a photo or video fills the window, the other columns are hidden.
        guard expandedColumnID == nil || expandedColumnID == column.id else { return }
        activeColumnID = column.id
        columnNavigationToken += 1
        columnScrollIsInstant = false
        scrollRequestColumnID = column.id
        columnScrollRequest = ColumnNavigation(action: .focus, token: columnNavigationToken)
        navigate(column, .focus)

        guard flash else { return }
        flashToken += 1
        let token = flashToken
        flashingColumnID = column.id
        if NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) {
                if flashToken == token { flashingColumnID = nil }
            }
        } else {
            // On the next turn, so the tint is drawn before it starts fading.
            DispatchQueue.main.async {
                guard flashToken == token else { return }
                withAnimation(.easeOut(duration: 0.6)) { flashingColumnID = nil }
            }
        }
    }

    /// ⌃Tab / ⌃⇧Tab: goes to the next or previous column, wrapping around.
    private func goToAdjacentColumn(by delta: Int) {
        let columns = appConfig.columns
        guard !columns.isEmpty, let active = activeColumn,
              let index = columns.firstIndex(where: { $0.id == active.id }) else { return }
        let count = columns.count
        goToColumn(columns[((index + delta) % count + count) % count])
    }

    /// ⌥⌘← / ⌥⌘→: moves the active column one place over; it stays active, in view and focused.
    private func moveActiveColumn(by delta: Int) {
        guard pendingLoginAccountKey == nil, let column = activeColumn else { return }
        moveColumn(column, by: delta)
        // Once the new order is laid out, so the scroll goes to the column's new place.
        DispatchQueue.main.async {
            goToColumn(column, flash: false)
        }
    }

    /// Whether the column has a page to go back in or reload: a profile column has none until its
    /// account is signed in, nor does a custom column without a valid address.
    private func columnHasPage(_ column: AppConfig.Column) -> Bool {
        switch column.type {
        case .profile: return profileUrls[column.accountKey] != nil
        case .custom: return column.url.flatMap { URL(string: $0) } != nil
        case .forYou, .following, .notifications, .search: return true
        }
    }

    /// What the menu bar shows: the columns, the active one and what can be done with it.
    private var menuState: DeckCommands.State {
        let active = activeColumn
        return DeckCommands.State(
            hasDeck: true,
            isDeckShown: pendingLoginAccountKey == nil && !isShowingColumnsSheet && renamingColumn == nil
                && !isShowingQuickSearch && !isShowingSkins && !isShowingReplies,
            columnTitles: menuColumnTitles,
            activeIndex: active.flatMap { active in appConfig.columns.firstIndex { $0.id == active.id } },
            canGoBack: active.map { columnsThatCanGoBack.contains($0.id) } ?? false,
            hasPage: active.map(columnHasPage) ?? false,
            activeHasWidth: active.map { $0.width != .normal } ?? false,
            hasFixedColumnWidth: isWindowFittingEnabled,
            canZoomIn: pageZoom < Self.zoomRange.upperBound,
            canZoomOut: pageZoom > Self.zoomRange.lowerBound,
            activeRefresh: active?.refresh,
            showsUnreadCounts: showUnreadCounts,
            appearanceMode: appearanceMode,
            isAppearanceUpdating: isDarkModeUpdating,
            skinID: look.skin.id,
            variantID: look.variant.id,
            extras: Dictionary(uniqueKeysWithValues: look.extras.map { ($0.id, $0.isOn) }),
            isCustomized: !(skinCustom[look.skin.id]?.isEmpty ?? true),
            themeID: look.customization.theme,
            accentHex: chosenAccent,
            typographyID: look.customization.typography,
            postFontID: look.customization.postFont,
            appearanceLockName: appearanceLockName)
    }

    /// Carries out a menu bar command. The menus already disable what can't apply right now.
    private func perform(_ command: DeckCommands.Command) {
        switch command {
        case .zoomIn: zoom(by: Self.zoomStep)
        case .zoomOut: zoom(by: -Self.zoomStep)
        case .actualSize: pageZoom = 1
        case .refreshAll: refreshSwitch.toggle()
        case .fitWindow:
            if isWindowFittingEnabled { fitWindowRequestToken += 1 }
        case .goToColumn(let number): goToColumn(number)
        case .nextColumn: goToAdjacentColumn(by: 1)
        case .previousColumn: goToAdjacentColumn(by: -1)
        case .moveLeft: moveActiveColumn(by: -1)
        case .moveRight: moveActiveColumn(by: 1)
        case .editColumns:
            if pendingLoginAccountKey == nil, !isShowingReplies { isShowingColumnsSheet = true }
        case .goToColumnOrSearch:
            if pendingLoginAccountKey == nil, !isShowingColumnsSheet, renamingColumn == nil, !isShowingSkins,
               !isShowingReplies {
                isShowingQuickSearch = true
            }
        case .showShortcuts:
            if pendingLoginAccountKey == nil { isShowingShortcuts.toggle() }
        case .renameColumn:
            if pendingLoginAccountKey == nil, let column = activeColumn { renamingColumn = column }
        case .narrowerColumn, .widerColumn, .resetWidth:
            guard pendingLoginAccountKey == nil, let column = activeColumn else { return }
            switch command {
            case .narrowerColumn: changeColumnWidth(column, by: -Self.widthStep)
            case .widerColumn: changeColumnWidth(column, by: Self.widthStep)
            default: setColumnWidth(column.id, to: .normal)
            }
        case .back, .reloadColumn, .scrollToTop, .removeColumn:
            guard pendingLoginAccountKey == nil, let column = activeColumn else { return }
            switch command {
            case .back:
                if columnsThatCanGoBack.contains(column.id) { navigate(column, .back) }
            case .reloadColumn:
                if columnHasPage(column) { navigate(column, .start) }
            case .scrollToTop:
                if columnHasPage(column) { scrollToTop(column) }
            default:
                removeColumn(column)
            }
        case .setAutoRefresh(let refresh):
            if pendingLoginAccountKey == nil, let column = activeColumn { setColumnRefresh(column.id, to: refresh) }
        case .setShowUnreadCounts(let shows): showUnreadCounts = shows
        case .setAppearance(let mode): setAppearance(mode)
        case .setSkin(let id): setSkin(id)
        case .setVariant(let id): setVariant(id)
        case .setExtra(let id, let isOn):
            let current = look
            editCustomization { $0.extras = Self.extrasSetting(id, isOn, in: $0, look: current) }
        case .resetSkin: resetSkin()
        case .setTheme(let id): setTheme(id)
        case .setAccent(let hex): editCustomization { $0.accent = DeckAccent.saved(hex) }
        case .setTypography(let id): setTypography(id)
        case .setPostFont(let id): setPostFont(id)
        }
    }

    private func scrollToTop(_ column: AppConfig.Column) {
        navigate(column, .scrollToTop(smooth: !NSWorkspace.shared.accessibilityDisplayShouldReduceMotion))
    }

    // When columnWidth isn't set, column width is derived from the window's own width
    // (see `baseWidth` below), so fitting the window to the column width would be circular.
    // The fit-to-content feature only makes sense when columnWidth is explicitly configured.
    private var isWindowFittingEnabled: Bool { appConfig.columnWidth != nil }

    /// The account whose login screen is showing, or nil once every account is ready.
    private var pendingLoginAccountKey: String? {
        appConfig.accountKeys.first { profileUrls[$0] == nil && !skippedAccountKeys.contains($0) }
    }

    private var hasMultipleAccounts: Bool { appConfig.accountKeys.count > 1 }

    /// Whether the launch screen covers the window: while each account's session is checked behind
    /// it, and for a moment at least, so it never flashes.
    private var showsLaunchSplash: Bool {
        guard !isLaunchSplashDone else { return false }
        if let key = pendingLoginAccountKey { return revealedLoginAccountKey != key }
        return !hasSplashMinimumElapsed
    }

    /// The name an account key was given in settings.json, as first written; nil for the default session.
    private func accountName(_ accountKey: String) -> String? {
        guard !accountKey.isEmpty else { return nil }
        return appConfig.columns.first { $0.accountKey == accountKey }?.account?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? accountKey
    }

    /// "Sign In" on a profile column of a skipped account: shows that account's login screen over
    /// the deck, which comes back when it signs in or is skipped again.
    private func signIn(accountKey: String) {
        guard pendingLoginAccountKey == nil else { return }
        // Typing shouldn't go on into a column hidden under the login screen.
        NSApp.keyWindow?.makeFirstResponder(nil)
        skippedAccountKeys.remove(accountKey)
    }

    /// Whether the column's account was skipped or isn't signed in yet (any kind of 𝕏 column). Its
    /// title bar offers Sign In; a profile column also shows the Sign In card instead of a page.
    private func columnNeedsSignIn(_ column: AppConfig.Column) -> Bool {
        column.isXColumn && pendingLoginAccountKey == nil && profileUrls[column.accountKey] == nil
    }

    /// Each account's dot color on the title bars; empty while the deck uses a single account.
    private var accountColors: [String: String] { AppConfig.accountColors(for: appConfig.columns) }

    /// Gives the column the user's name for it (or the default one, when the name is left empty)
    /// and saves it. Only the title changes, so no page reloads.
    private func renameColumn(_ id: UUID, to newTitle: String) {
        guard let index = appConfig.columns.firstIndex(where: { $0.id == id }) else { return }
        var title = AppConfig.Column.normalizedTitle(newTitle)
        if title == appConfig.columns[index].defaultTitle { title = nil }
        guard title != appConfig.columns[index].title else { return }
        appConfig.columns[index].title = title
        do {
            try AppConfig.saveColumns(appConfig.columns)
        } catch {
            alertMessage = "Couldn't save settings.json. The new name will be lost when the app quits."
        }
    }

    /// Gives the column a width (or the default one, `.normal`) and saves it. Only its frame changes,
    /// so no page reloads.
    private func setColumnWidth(_ id: UUID, to width: AppConfig.Column.Width) {
        guard draggingColumnID == nil,
              let index = appConfig.columns.firstIndex(where: { $0.id == id }),
              appConfig.columns[index].width != width else { return }
        appConfig.columns[index].width = width
        do {
            try AppConfig.saveColumns(appConfig.columns)
        } catch {
            alertMessage = "Couldn't save settings.json. The new width will be lost when the app quits."
        }
    }

    /// What the side headers leave of the columns area, for the columns to share.
    private func availableColumnsWidth(areaWidth: CGFloat) -> CGFloat {
        // For one column, reserve space for the side header; with several, subtract every side
        // header's width from the total available width.
        let sideHeaderCount = CGFloat(max(sideHeaderColumnIDs.count, 1))
        return appConfig.columns.count == 1
            ? areaWidth - Self.sideHeaderWidth
            : areaWidth - Self.sideHeaderWidth * sideHeaderCount
    }

    /// Each column's width before zoom (see `AppConfig.baseColumnWidths`). While an edge is dragged,
    /// the other columns keep the widths they had when it began, so only the dragged one changes.
    private func columnBaseWidths(areaWidth: CGFloat) -> [UUID: CGFloat] {
        if let resize = columnResize {
            var widths = resize.widthsAtStart
            widths[resize.columnID] = resize.width
            return widths
        }
        let widths = AppConfig.baseColumnWidths(
            for: appConfig.columns, columnWidth: appConfig.columnWidth.map(CGFloat.init),
            availableWidth: availableColumnsWidth(areaWidth: areaWidth))
        return Dictionary(zip(appConfig.columns.map(\.id), widths), uniquingKeysWith: { first, _ in first })
    }

    /// The width the column gets without a width of its own, before zoom.
    private func defaultColumnWidth(_ id: UUID, areaWidth: CGFloat) -> CGFloat {
        guard let index = appConfig.columns.firstIndex(where: { $0.id == id }) else { return 0 }
        return AppConfig.defaultColumnWidth(
            at: index, in: appConfig.columns, columnWidth: appConfig.columnWidth.map(CGFloat.init),
            availableWidth: availableColumnsWidth(areaWidth: areaWidth))
    }

    /// Wider and Narrower (menus, VoiceOver): the column's current width plus `delta`, saved as its own.
    private func changeColumnWidth(_ column: AppConfig.Column, by delta: CGFloat) {
        guard columnResize == nil,
              let current = columnBaseWidths(areaWidth: columnsAreaWidth)[column.id] else { return }
        setColumnWidth(column.id, to: .fixed((current + delta).rounded()))
    }

    /// Follows the pointer while the edge on the column's right is dragged: the column takes the
    /// width under the pointer (within range, snapping to the default one) and the columns on its
    /// right move along. Only frames change, so no page reloads; nothing is saved until the drop.
    private func updateColumnResize(_ column: AppConfig.Column, translation: CGFloat) {
        if columnResize == nil {
            guard draggingColumnID == nil, columnsAtDragStart == nil, expandedColumnID == nil else { return }
            let widths = columnBaseWidths(areaWidth: columnsAreaWidth)
            let width = widths[column.id] ?? 0
            columnResize = ColumnResize(
                columnID: column.id, widthsAtStart: widths, startWidth: width,
                defaultWidth: defaultColumnWidth(column.id, areaWidth: columnsAreaWidth),
                width: width, isAtDefault: column.width == .normal)
            activeColumnID = column.id
        }
        guard var resize = columnResize, resize.columnID == column.id else { return }
        let zoom = CGFloat(pageZoom)
        let proposed = AppConfig.Column.Width.clamped((resize.startWidth + translation / zoom).rounded())
        resize.isAtDefault = abs(proposed - resize.defaultWidth) * zoom <= Self.resizeSnapDistance
        resize.width = resize.isAtDefault ? resize.defaultWidth : proposed
        columnResize = resize
    }

    /// Saves the dragged width: a width of its own, or none when it was let go at the default one.
    private func endColumnResize(_ column: AppConfig.Column) {
        guard let resize = columnResize, resize.columnID == column.id else { return }
        columnResize = nil
        setColumnWidth(column.id, to: resize.isAtDefault ? .normal : .fixed(resize.width))
    }

    /// The accounts the ⌘K sheet's search offers: nil while the deck uses a single one (no picker).
    private var quickSearchAccounts: QuickOpenSheet.Accounts? {
        let names = AppConfig.Column.accountNames(in: appConfig.columns)
        let usesDefault = appConfig.columns.contains { $0.accountKey.isEmpty }
        guard names.count + (usesDefault ? 1 : 0) > 1 else { return nil }
        let activeKey = activeColumn?.accountKey ?? ""
        return QuickOpenSheet.Accounts(
            names: names, selected: names.first { $0.lowercased() == activeKey })
    }

    /// The deck's 𝕏 accounts for the Replies sheet, by their @name once they're signed in.
    private var replyAccounts: [ReplyAccount] {
        var seen: Set<String> = []
        return appConfig.columns.filter { $0.isXColumn && seen.insert($0.accountKey).inserted }.map { column in
            let key = column.accountKey
            return ReplyAccount(
                key: key, handle: profileUrls[key]?.lastPathComponent, fallbackName: accountName(key) ?? "Default")
        }
    }

    /// The columns the ⌘K sheet lists, in order.
    private var quickOpenColumns: [QuickOpenColumn] {
        let colors = accountColors
        return appConfig.columns.enumerated().map { index, column in
            QuickOpenColumn(
                id: column.id, title: column.displayTitle, systemImage: column.displaySystemImage,
                handle: profileUrls[column.accountKey].map { "@" + $0.lastPathComponent },
                accountName: accountName(column.accountKey),
                accountColor: colors[column.accountKey],
                shortcut: index < 9 ? "⌘\(index + 1)" : nil)
        }
    }

    /// ⌘K on a column: once the sheet has gone, the same as ⌘1…⌘9 (scroll, keyboard, flash).
    private func goToColumnFromQuickOpen(_ id: UUID) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
            guard let column = appConfig.columns.first(where: { $0.id == id }) else { return }
            goToColumn(column)
        }
    }

    /// ⌘K: adds a search column right after the active one, saves, and goes to it. The other
    /// columns keep their pages.
    private func addSearchColumn(query: String, account: String?) {
        let query = query.trimmingCharacters(in: .whitespacesAndNewlines)
        // With a single account, the new column uses the one the deck uses.
        let account = quickSearchAccounts == nil ? activeColumn?.account : account
        guard draggingColumnID == nil, !query.isEmpty,
              let column = AppConfig.Column.search(query, account: account) else { return }
        var columns = appConfig.columns
        let activeIndex = activeColumn.flatMap { active in columns.firstIndex { $0.id == active.id } }
        columns.insert(column, at: activeIndex.map { $0 + 1 } ?? columns.endIndex)
        withAnimation(reorderAnimation) {
            applyColumns(columns)
        }
        activeColumnID = column.id
        // Once the sheet has gone and the new column's web view exists, so it can take the keyboard.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
            goToColumn(column)
        }
    }

    /// The columns a right-clicked link can be opened in: every other column with a page of its
    /// own, by name (and account, with more than one).
    private func linkTargets(besides column: AppConfig.Column) -> [LinkTarget] {
        let showsAccount = hasMultipleAccounts
        return appConfig.columns.filter { $0.id != column.id && columnHasPage($0) }.map { other in
            let account = other.account?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            let title = showsAccount && other.isXColumn
                ? "\(other.displayTitle) · \(account.isEmpty ? "Default account" : account)"
                : other.displayTitle
            return LinkTarget(id: other.id, title: title)
        }
    }

    /// "Open Link in New Column" (no target: a column for the link, right after the one it was in,
    /// with the same account) or "Open Link in Column ▸" (the target goes to the link, and Back
    /// brings it back).
    private func openLink(_ link: URL, from sourceID: UUID, in targetID: UUID?) {
        guard draggingColumnID == nil else { return }
        if let targetID {
            guard let target = appConfig.columns.first(where: { $0.id == targetID }) else { return }
            navigate(target, .open(link))
            // Later, so the focus request doesn't replace the open one before the column gets it.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) {
                guard let target = appConfig.columns.first(where: { $0.id == targetID }) else { return }
                goToColumn(target)
            }
            return
        }
        var columns = appConfig.columns
        let sourceIndex = columns.firstIndex { $0.id == sourceID }
        let account = sourceIndex.map { columns[$0].account } ?? activeColumn?.account
        let column = AppConfig.Column(type: .custom, url: link.absoluteString, account: account)
        columns.insert(column, at: sourceIndex.map { $0 + 1 } ?? columns.endIndex)
        withAnimation(reorderAnimation) {
            applyColumns(columns)
        }
        activeColumnID = column.id
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
            goToColumn(column)
        }
    }

    /// The column the column commands act on; the first one until another becomes active.
    private var activeColumn: AppConfig.Column? {
        appConfig.columns.first { $0.id == activeColumnID } ?? appConfig.columns.first
    }

    /// The order that decides which columns show 𝕏's side navigation: frozen while a column is dragged.
    private var roleColumns: [AppConfig.Column] { columnsAtDragStart ?? appConfig.columns }

    /// Columns that keep 𝕏's side navigation: the first 𝕏 column of each account,
    /// so every account has its own navigation, Post button and avatar.
    private var sideHeaderColumnIDs: Set<UUID> {
        var seenAccountKeys: Set<String> = []
        var ids: Set<UUID> = []
        for column in roleColumns where column.isXColumn {
            if seenAccountKeys.insert(column.accountKey).inserted {
                ids.insert(column.id)
            }
        }
        return ids
    }

    /// Names the column and the account it uses, so similar-looking columns can be told apart.
    private func columnTitleBar(column: AppConfig.Column, columnWidths: [UUID: CGFloat]) -> some View {
        let title = column.displayTitle
        let handle: String? = {
            if let profileUrl = profileUrls[column.accountKey] {
                return "@" + profileUrl.lastPathComponent
            }
            return column.accountKey.isEmpty ? nil : column.account
        }()
        let isDragging = draggingColumnID == column.id
        let index = appConfig.columns.firstIndex { $0.id == column.id } ?? 0
        let canMoveLeft = index > 0
        let canMoveRight = index < appConfig.columns.count - 1
        let canGoBack = columnsThatCanGoBack.contains(column.id)
        let isLoading = loadingColumnIDs.contains(column.id)
        let isFlashing = flashingColumnID == column.id
        let isActive = activeColumn?.id == column.id
        let hasPage = columnHasPage(column)
        let needsSignIn = columnNeedsSignIn(column)
        let accountColor = accountColors[column.accountKey].map { Color(hex: $0) }
        let unread = unreadPillCounts[column.id]
        let look = self.look
        let place = TitleBarPlace(
            position: index, x: appConfig.columns.prefix(index).reduce(0) { $0 + slotWidth(of: $1, columnWidths: columnWidths) },
            width: slotWidth(of: column, columnWidths: columnWidths))
        // Built in steps: as one long expression it takes the compiler too long to type-check.
        let content = titleBarContent(
            column, title: title, handle: handle, canGoBack: canGoBack, isDragging: isDragging,
            isActive: isActive, needsSignIn: needsSignIn, accountColor: accountColor, unread: unread,
            look: look, place: place)
        let decorated = decorateTitleBar(
            content, isLoading: isLoading, isActive: isActive, isDragging: isDragging, isFlashing: isFlashing,
            look: look, position: index)
        let interactive = titleBarInteractions(decorated, column: column, columnWidths: columnWidths)
        return titleBarMenuAndAccessibility(
            interactive, column: column, title: title, needsSignIn: needsSignIn, canGoBack: canGoBack,
            hasPage: hasPage, canMoveLeft: canMoveLeft, canMoveRight: canMoveRight, isActive: isActive,
            isLoading: isLoading, unread: unread)
    }

    private func titleBarContent(
        _ column: AppConfig.Column, title: String, handle: String?, canGoBack: Bool, isDragging: Bool,
        isActive: Bool, needsSignIn: Bool, accountColor: Color?, unread: UnreadCount?, look: DeckLook,
        place: TitleBarPlace
    ) -> some View {
        let foreground = look.isNone
            ? Self.textColor(for: backgroundColor) : look.titleBarForeground(isActive: isActive, position: place.position)
        return HStack(spacing: 6) {
            if canGoBack {
                Button {
                    activeColumnID = column.id
                    navigate(column, .back)
                } label: {
                    Image(systemName: "chevron.left")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundColor(deckAccentText)
                        .frame(width: 24, height: 24)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .padding(.leading, -8)
                .help("Back")
                .accessibilityLabel("Back, in \(title)")
            }
            Image(systemName: "line.3.horizontal")
                .font(.system(size: 10, weight: .semibold))
                .opacity(isDragging ? 1 : 0.55)
            if !look.isNone {
                SkinColumnIndex(position: place.position, isActive: isActive)
            }
            Image(systemName: column.displaySystemImage)
                .foregroundColor(
                    look.isNone
                        ? (isActive ? deckAccentText : Self.textColor(for: backgroundColor))
                        : look.titleBarIconColor(isActive: isActive, position: place.position))
            titleBarTitle(title, isActive: isActive, look: look)
            if let unread {
                UnreadPill(count: unread)
            }
            Spacer(minLength: 4)
            if needsSignIn {
                ColumnSignInChip(accountName: accountName(column.accountKey)) {
                    signIn(accountKey: column.accountKey)
                }
            }
            if !look.isNone {
                SkinColumnMetrics(x: place.x, width: place.width)
            }
            if let accountColor {
                SkinAccountDot(color: accountColor)
            }
            if let handle {
                Text(handle)
                    .lineLimit(1)
            }
        }
        .font(.system(size: 12))
        .foregroundColor(foreground)
        .padding(.horizontal, 10)
        .frame(height: Self.titleBarHeight)
    }

    @ViewBuilder
    private func titleBarTitle(_ title: String, isActive: Bool, look: DeckLook) -> some View {
        if look.isNone {
            Text(title)
                .font(typography.display(size: 12, fallback: .system(size: 12, weight: .semibold)))
                .lineLimit(1)
                .truncationMode(.middle)
        } else {
            SkinTitleBarTitle(title: title, isActive: isActive)
        }
    }

    @ViewBuilder
    private func decorateTitleBar<V: View>(
        _ bar: V, isLoading: Bool, isActive: Bool, isDragging: Bool, isFlashing: Bool, look: DeckLook,
        position: Int
    ) -> some View {
        if look.isNone {
            decorateTitleBar(bar, isLoading: isLoading, isActive: isActive, isDragging: isDragging, isFlashing: isFlashing)
        } else {
            bar
                .background(
                    ZStack {
                        SkinTitleBarBackground(isActive: isActive, position: position)
                        // The flash after ⌘1…⌘9 and the lifted column, over the bar's own fill.
                        deckAccent.opacity(isDragging ? 0.16 : 0.3)
                            .opacity(isDragging || isFlashing ? 1 : 0)
                    })
                .overlay(SkinTitleBarOverlay(isActive: isActive, isLoading: isLoading))
                .clipped()
                .contentShape(Rectangle())
        }
    }

    /// 𝕏 Default's title bar, exactly as before skins.
    private func decorateTitleBar<V: View>(
        _ bar: V, isLoading: Bool, isActive: Bool, isDragging: Bool, isFlashing: Bool
    ) -> some View {
        bar
        .overlay(
            Rectangle()
                .frame(height: 1)
                .foregroundColor(Self.borderColor(for: backgroundColor)),
            alignment: .bottom
        )
        .overlay(alignment: .bottom) {
            if isLoading {
                ColumnLoadingBar()
            }
        }
        // The active column: a line along the top of its bar.
        .overlay(alignment: .top) {
            if isActive {
                Rectangle()
                    .fill(deckAccentText)
                    .frame(height: 2)
                    .accessibilityHidden(true)
            }
        }
        .overlay(
            Rectangle()
                .frame(width: 1)
                .foregroundColor(Self.borderColor(for: backgroundColor)),
            alignment: .trailing
        )
        // The flash after ⌘1…⌘9 fades through the view's opacity, which always animates.
        .background(
            deckAccent.opacity(isDragging ? 0.16 : 0.3)
                .opacity(isDragging || isFlashing ? 1 : 0))
        .foregroundColor(isDragging ? deckAccentText : Self.textColor(for: backgroundColor))
        .clipped()
        .contentShape(Rectangle())
        // set() rather than push()/pop(): unbalanced hover events (a drag, a sheet opening) can't
        // leave the hand cursor stuck.

    }

    private func titleBarInteractions<V: View>(
        _ bar: V, column: AppConfig.Column, columnWidths: [UUID: CGFloat]
    ) -> some View {
        bar
        .onHover { inside in
            guard draggingColumnID == nil else { return }
            (inside ? NSCursor.openHand : NSCursor.arrow).set()
        }
        // A click that doesn't become a drag scrolls the page to the top (the Back button, a
        // child, still gets its own clicks).
        .gesture(
            DragGesture(minimumDistance: 3, coordinateSpace: .global)
                .onChanged { value in
                    updateColumnDrag(column, translation: value.translation.width, columnWidths: columnWidths)
                }
                .onEnded { _ in endColumnDrag(column) }
                .exclusively(before: TapGesture().onEnded {
                    activeColumnID = column.id
                    scrollToTop(column)
                })
        )

    }

    private func titleBarMenuAndAccessibility<V: View>(
        _ bar: V, column: AppConfig.Column, title: String, needsSignIn: Bool, canGoBack: Bool,
        hasPage: Bool, canMoveLeft: Bool, canMoveRight: Bool, isActive: Bool, isLoading: Bool,
        unread: UnreadCount?
    ) -> some View {
        bar
        .contextMenu {
            columnContextMenu(
                column, title: title, needsSignIn: needsSignIn, canGoBack: canGoBack, hasPage: hasPage,
                canMoveLeft: canMoveLeft, canMoveRight: canMoveRight)
        }
        .help(titleBarHelp(column))
        .accessibilityElement(children: .combine)
        .accessibilityValue(titleBarAccessibilityValue(isActive: isActive, isLoading: isLoading, unread: unread))
        .accessibilityHint("Click to scroll to top. Drag to move this column.")
        .accessibilityAction(named: "Scroll to Top") { scrollToTop(column) }
        .accessibilityAction(named: "Back") { navigate(column, .back) }
        .accessibilityAction(named: "Reload Column") { navigate(column, .start) }
        .accessibilityAction(named: "Move Left") { moveColumn(column, by: -1) }
        .accessibilityAction(named: "Move Right") { moveColumn(column, by: 1) }
        .accessibilityAction(named: "Remove Column") { removeColumn(column) }
        .accessibilityAction(named: "Rename Column") { renamingColumn = column }
        .modifier(WidthAccessibilityActions(
            makeWider: { changeColumnWidth(column, by: Self.widthStep) },
            makeNarrower: { changeColumnWidth(column, by: -Self.widthStep) },
            resetWidth: { setColumnWidth(column.id, to: .normal) }))
        // The bar is one accessibility element, so the Sign In chip inside it is reached as an action.
        .modifier(SignInAccessibilityAction(
            label: needsSignIn ? ColumnSignInChip.accessibilityLabel(for: accountName(column.accountKey)) : nil
        ) {
            signIn(accountKey: column.accountKey)
        })

    }

    // Its own function so the title bar stays small enough for the compiler to type-check in time.
    @ViewBuilder
    private func columnContextMenu(
        _ column: AppConfig.Column, title: String, needsSignIn: Bool, canGoBack: Bool, hasPage: Bool,
        canMoveLeft: Bool, canMoveRight: Bool
    ) -> some View {
        if needsSignIn {
            Button("Sign In…") { signIn(accountKey: column.accountKey) }
            Divider()
        }
        Button("Back") { navigate(column, .back) }
            .disabled(!canGoBack)
        Button("Back to \(title)") { navigate(column, .start) }
            .disabled(!hasPage)
        Button("Reload Column") { navigate(column, .start) }
            .disabled(!hasPage)
        Button("Rename…") { renamingColumn = column }
        widthMenu(for: column)
        autoRefreshMenu(for: column)
        Divider()
        Button("Move Left") { moveColumn(column, by: -1) }
            .disabled(!canMoveLeft)
        Button("Move Right") { moveColumn(column, by: 1) }
            .disabled(!canMoveRight)
        Divider()
        Button("Remove Column") { removeColumn(column) }
            .disabled(appConfig.columns.count <= 1)
        Button("Edit Columns…") { isShowingColumnsSheet = true }
    }

    private func widthMenu(for column: AppConfig.Column) -> some View {
        Menu("Width") {
            Button("Narrower") { changeColumnWidth(column, by: -Self.widthStep) }
            Button("Wider") { changeColumnWidth(column, by: Self.widthStep) }
            Divider()
            Button("Reset Width") { setColumnWidth(column.id, to: .normal) }
                .disabled(column.width == .normal)
        }
    }

    /// Where each column's right edge is in the row (its own width plus the side header, if any).
    private func columnEdges(columnWidths: [UUID: CGFloat], sideHeaderColumnIDs: Set<UUID>) -> [ColumnEdge] {
        var x: CGFloat = 0
        var edges: [ColumnEdge] = []
        for column in appConfig.columns {
            x += columnWidths[column.id] ?? 0
            if sideHeaderColumnIDs.contains(column.id) { x += Self.sideHeaderWidth }
            edges.append(ColumnEdge(column: column, x: x))
        }
        return edges
    }

    /// The handles on the columns' right edges: drag one to resize its column, double-click it to
    /// reset the width. None for a single column, nor while a column is moved or fills the window.
    @ViewBuilder
    private func columnResizeHandles(
        columnWidths: [UUID: CGFloat], sideHeaderColumnIDs: Set<UUID>
    ) -> some View {
        if appConfig.columns.count > 1, expandedColumnID == nil, draggingColumnID == nil,
           columnsAtDragStart == nil {
            let edges = columnEdges(columnWidths: columnWidths, sideHeaderColumnIDs: sideHeaderColumnIDs)
            ZStack(alignment: .topLeading) {
                ForEach(edges) { edge in
                    resizeHandle(for: edge.column)
                        .offset(x: edge.x - Self.resizeHandleWidth / 2)
                }
                if let resize = columnResize, let edge = edges.first(where: { $0.id == resize.columnID }) {
                    // Near the top of the handle, inside the column being resized.
                    resizeLabel(resize)
                        .frame(width: max(edge.x - Self.resizeHandleWidth, 0), alignment: .trailing)
                        .offset(y: Self.titleBarHeight + 8)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            // Made again whenever the columns change, so the handles always sit above the web views
            // of columns added since.
            .id(appConfig.columns.map(\.id))
        }
    }

    private func resizeHandle(for column: AppConfig.Column) -> some View {
        ColumnResizeHandle(
            isResizing: columnResize?.columnID == column.id,
            accent: NSColor(deckAccentText),
            onChanged: { translation in updateColumnResize(column, translation: translation) },
            onEnded: { endColumnResize(column) },
            onReset: { setColumnWidth(column.id, to: .normal) })
        .frame(width: Self.resizeHandleWidth)
        .frame(maxHeight: .infinity)
    }

    /// The width being dragged, in points at 100% zoom, or "Default" where it snaps to the default.
    private func resizeLabel(_ resize: ColumnResize) -> some View {
        Text(resize.isAtDefault ? "Default" : "\(Int(resize.width.rounded()))")
            .font(typography.numeric(size: 11))
            .foregroundColor(Self.textColor(for: backgroundColor))
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .background(RoundedRectangle(cornerRadius: 4).fill(backgroundColor))
            .overlay(
                RoundedRectangle(cornerRadius: 4).strokeBorder(Self.borderColor(for: backgroundColor), lineWidth: 1))
            .fixedSize()
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }

    private func navigate(_ column: AppConfig.Column, _ action: ColumnNavigation.Action) {
        // Opening the column's own page again (Reload, Back to…, Try Again) brings it back.
        if action == .start { stoppedColumnIDs.remove(column.id) }
        columnNavigationToken += 1
        columnNavigation[column.id] = ColumnNavigation(action: action, token: columnNavigationToken)
    }

    /// The column's page process died (WebKit crashed, or macOS closed it to free memory), leaving
    /// it blank. The first time in a while it just reloads, with only the loading bar to show for
    /// it; if it dies again soon after, it shows a card instead of reloading in a loop.
    private func columnProcessDidTerminate(_ column: AppConfig.Column) {
        guard appConfig.columns.contains(where: { $0.id == column.id }) else { return }
        let now = Date()
        if ColumnRecovery.shouldAutoRecover(lastRecoveryAt: lastAutoRecovery[column.id], now: now) {
            lastAutoRecovery[column.id] = now
            navigate(column, .start)
        } else {
            stoppedColumnIDs.insert(column.id)
        }
    }

    /// The card over a column whose page stopped or failed to load, if any.
    @ViewBuilder
    private func columnProblemCard(_ column: AppConfig.Column) -> some View {
        if stoppedColumnIDs.contains(column.id) {
            ColumnLoadErrorView(
                title: "This column stopped",
                message: "Its page closed unexpectedly, often to free memory.",
                buttonTitle: "Reload",
                backgroundColor: backgroundColor,
                secondaryTextColor: Self.textColor(for: backgroundColor)
            ) {
                navigate(column, .start)
            }
        } else if let message = columnLoadErrors[column.id] {
            ColumnLoadErrorView(
                title: "Couldn't load this column",
                message: message,
                buttonTitle: "Try Again",
                backgroundColor: backgroundColor,
                secondaryTextColor: Self.textColor(for: backgroundColor)
            ) {
                navigate(column, .start)
            }
        }
    }

    @ViewBuilder
    private func makeColumn(
        column: AppConfig.Column, showsSideHeader: Bool,
        profileUrl: URL?, columnWidth: CGFloat
    )
        -> some View
    {
        let width = showsSideHeader ? columnWidth + Self.sideHeaderWidth : columnWidth
        let (url, typeScripts): (Binding<URL>?, [WebViewConfigurations.OnLoadScript]) = {
            switch column.type {
            case .forYou: return ($homeUrl, [.clickForYouTab])
            case .following: return ($homeUrl, [.clickFollowingTab])
            case .notifications: return ($notificationsUrl, [])
            // Shows nothing until the account's profile URL is known.
            case .profile: return (profileUrl.map { .constant($0) }, [])
            case .search: return (.constant(Self.searchUrl), [])
            case .custom: return (column.url.flatMap { URL(string: $0) }.map { .constant($0) }, [])
            }
        }()

        if let url {
            let skeleton = skeletonScript(for: column)
            let pageBackground = Color(hex: pageColors.background)
            WebView(
                url: url, alertMessage: $alertMessage,
                messageFromWebView: $webViewMessage,
                scriptExecutionRequest: scriptExecutionRequest,
                scriptExecutionToken: scriptExecutionToken,
                refreshSwitch: refreshSwitch,
                makeConfiguration: {
                    [hideAds, pageTheme = currentTheme.id, themeAccent = pageAccent, themeAccentText = pageAccentText,
                     pageFont = postFont.id, skinTreatment = look.pageTreatment, skinFlags = look.pageFlags] in
                    // The skeleton first, so it covers the page as soon as the document has a root.
                    var scripts: [WebViewConfigurations.OnLoadScript] = [
                        .global, .skeleton, skeleton, .detectMediaOverlay(columnID: column.id.uuidString),
                    ]
                    if column.isXColumn {
                        // Every 𝕏 column reports the theme (they all share it), so no column has to
                        // be rebuilt when a different one becomes the leftmost.
                        scripts.append(contentsOf: [
                            .applyTheme, .setTheme(theme: pageTheme, accent: themeAccent, accentText: themeAccentText),
                            .applySkin, .setSkin(treatment: skinTreatment, flags: skinFlags),
                            .applyPostFont, .setPostFont(id: pageFont),
                            .findThemeColor, .findAvatar, .hideBottomBar, .videoDownload, .replyLaterMenu, .contextLink,
                        ])
                        if !showsSideHeader {
                            scripts.append(contentsOf: [.hideSideHeader, .hidePostArea])
                        }
                    }
                    if hideAds {
                        scripts.append(.hideAds)
                    }
                    return WebViewConfigurations.makeConfiguration(
                        onLoadScripts: scripts + typeScripts, accountKey: column.accountKey)
                },
                isCompact: column.isXColumn ? !showsSideHeader : nil,
                themeScript: column.isXColumn ? themeScript : nil,
                postFontScript: column.isXColumn ? postFontScript : nil,
                skinScript: column.isXColumn ? skinScript : nil,
                skeletonScript: skeleton.scriptContent,
                pageBackground: NSColor(pageBackground),
                pageDrawsOwnBackground: column.isXColumn,
                downloadStatesScript: downloadStatesToken == 0 ? nil : downloadStatesScript,
                downloadStatesToken: downloadStatesToken,
                onCanGoBackChange: { [columnID = column.id] canGoBack in
                    if canGoBack {
                        columnsThatCanGoBack.insert(columnID)
                    } else {
                        columnsThatCanGoBack.remove(columnID)
                    }
                },
                onLoadingChange: { [columnID = column.id] isLoading in
                    if isLoading {
                        loadingColumnIDs.insert(columnID)
                    } else {
                        loadingColumnIDs.remove(columnID)
                        // A title that came while loading may now count as nothing unread.
                        updateUnreadCount(from: columnID)
                    }
                },
                onLoadError: { [columnID = column.id] message in
                    columnLoadErrors[columnID] = message
                },
                onProcessTerminate: {
                    columnProcessDidTerminate(column)
                },
                navigationRequest: columnNavigation[column.id],
                onFocus: { [columnID = column.id] in
                    activeColumnID = columnID
                },
                onTitleChange: { [columnID = column.id] title in
                    columnTitleDidChange(columnID, title: title)
                },
                onIdleCheck: { [columnID = column.id] isIdle in
                    idleCheckDidFinish(columnID, isIdle: isIdle)
                },
                linkTargets: linkTargets(besides: column),
                onOpenLink: { [columnID = column.id] link, targetID in
                    openLink(link, from: columnID, in: targetID)
                },
                onAddReply: { [replyTray] link, text in replyTray.addPost(at: link, saying: text) }
            )
            // Behind the web view, which draws no background of its own until its page paints, so
            // a load starts in the page's colors rather than white.
            .background(pageBackground)
            // An overlay, not a replacement, so the web view (and its page) stays in place.
            .overlay {
                columnProblemCard(column)
            }
            .frame(width: width)
        } else if column.type == .profile {
            ColumnSignInView(
                backgroundColor: backgroundColor,
                secondaryTextColor: Self.textColor(for: backgroundColor)
            ) {
                signIn(accountKey: column.accountKey)
            }
            .frame(width: width)
        }
    }


    var body: some View {
        deck
            .onChange(of: dockBadge) { NSApp.dockTile.badgeLabel = $0 }
            .onChange(of: refreshPlan) { _ in updateRefreshTimers() }
            .onReceive(Self.systemAppearanceChanges) { _ in scheduleSystemAppearanceCheck() }
            .onAppear {
                NSApp.dockTile.badgeLabel = dockBadge
                updateRefreshTimers()
                // Match System: macOS may have changed while the app was closed.
                scheduleSystemAppearanceCheck()
            }
    }

    private var deck: some View {
        GeometryReader { geometry in
                    // Each account's first 𝕏 column keeps the side header, so there can be several.
                    let sideHeaderColumnIDs = self.sideHeaderColumnIDs
                    // A column with a width of its own (dragged) keeps it; with a fixed columnWidth the
                    // others are that times their weight (narrow, normal, wide); otherwise they share
                    // what's left of the window, less the side headers, in proportion to their weights.
                    // Then the zoom factor applies to all.
                    let columnWidths = columnBaseWidths(areaWidth: geometry.size.width)
                        .mapValues { $0 * CGFloat(pageZoom) }

                    ZStack {
                        // The other shortcuts are menu bar commands (XDeckApp). ⌘. stays as an alias of
                        // Actual Size (⌘0) without a menu item of its own.
                        Button("Actual Size") {
                            pageZoom = 1
                        }
                        .keyboardShortcut(".")
                        .opacity(0)
                        .accessibilityHidden(true)

                        let isLoggingIn = pendingLoginAccountKey != nil
                        if !isLoggingIn || hasShownDeck {
                            VStack(alignment: .leading, spacing: 0) {
                                // Its own ScrollView, separate from the bottom toolbar below: the toolbar's
                                // natural width can be wider than a narrow column configuration, and scrolling
                                // to see the rest of it shouldn't also scroll the columns out of view.
                                ScrollViewReader { columnsScroller in
                                    ScrollView(.horizontal) {
                                        VStack(alignment: .leading, spacing: 0) {
                                            HStack(spacing: 0) {
                                                ForEach(appConfig.columns) { column in
                                                    let showsSideHeader = sideHeaderColumnIDs.contains(column.id)
                                                    let isExpanded = expandedColumnID == column.id
                                                    let isHidden = expandedColumnID != nil && !isExpanded
                                                    let isDragging = draggingColumnID == column.id
                                                    let effectiveWidth: CGFloat = isExpanded
                                                        ? (showsSideHeader ? geometry.size.width - Self.sideHeaderWidth : geometry.size.width)
                                                        : columnWidths[column.id] ?? 0
                                                    let barWidth = isHidden ? 0 : (showsSideHeader ? effectiveWidth + Self.sideHeaderWidth : effectiveWidth)
                                                    VStack(spacing: 0) {
                                                        columnTitleBar(column: column, columnWidths: columnWidths)
                                                            .frame(width: barWidth)
                                                        makeColumn(
                                                            column: column,
                                                            showsSideHeader: showsSideHeader,
                                                            profileUrl: profileUrls[column.accountKey],
                                                            columnWidth: isHidden ? 0 : effectiveWidth
                                                        )
                                                    }
                                                    // The lifted column: an accent outline and a shadow on an
                                                    // opaque backing, since the web view itself can't cast one.
                                                    .overlay {
                                                        if isDragging {
                                                            Rectangle().strokeBorder(deckAccentText, lineWidth: 2)
                                                        }
                                                    }
                                                    .background(
                                                        Rectangle()
                                                            .fill(backgroundColor)
                                                            // Glasshouse: the aurora shows through the bar.
                                                            .padding(.top, look.hasGlass ? Self.titleBarHeight : 0)
                                                            .shadow(
                                                                color: .black.opacity(isDragging ? 0.35 : 0),
                                                                radius: 18, x: 0, y: 8)
                                                    )
                                                    .offset(x: isDragging ? dragOffset : 0)
                                                    // The slot it will drop into stays marked under it.
                                                    .background {
                                                        if isDragging {
                                                            RoundedRectangle(cornerRadius: 10)
                                                                .fill(deckAccent.opacity(0.08))
                                                                .overlay(
                                                                    RoundedRectangle(cornerRadius: 10)
                                                                        .strokeBorder(
                                                                            deckAccentText.opacity(0.55),
                                                                            style: StrokeStyle(lineWidth: 1.5, dash: [6, 4]))
                                                                )
                                                                .padding(8)
                                                        }
                                                    }
                                                    .zIndex(isDragging ? 1 : 0)
                                                    // It follows the cursor exactly; only the columns around it animate.
                                                    .transaction { transaction in
                                                        if isDragging { transaction.animation = nil }
                                                    }
                                                    .opacity(isHidden ? 0 : 1)
                                                    // Identity is the column alone: moving it or changing its role
                                                    // (side navigation) never rebuilds and reloads its page.
                                                    .id(column.id)
                                                }
                                            }
                                            // Above every column's web view, so the edges get the mouse.
                                            .overlay(alignment: .topLeading) {
                                                columnResizeHandles(
                                                    columnWidths: columnWidths, sideHeaderColumnIDs: sideHeaderColumnIDs)
                                            }
                                        }
                                        // Measured here so the window fits the columns themselves.
                                        .background {
                                            if isWindowFittingEnabled {
                                                GeometryReader { contentGeometry in
                                                    Color.clear.preference(
                                                        key: ContentWidthPreferenceKey.self, value: contentGeometry.size.width)
                                                }
                                            }
                                        }
                                        .frame(minWidth: geometry.size.width, alignment: .leading)
                                    }
                                    .onChange(of: columnScrollRequest) { _ in
                                        guard let id = scrollRequestColumnID else { return }
                                        // No anchor: only as far as it takes to show the whole column.
                                        withAnimation(columnScrollIsInstant ? nil : reorderAnimation) {
                                            columnsScroller.scrollTo(id)
                                        }
                                    }
                                }
                                .alert(isPresented: $isShowingAlert) {
                                    Alert(title: Text(alertMessage ?? ""))
                                }
                                // Floats over the columns, centered just above the toolbar.
                                .overlay(alignment: .bottom) {
                                    if let removedColumn {
                                        UndoRemoveToast(
                                            title: removedColumn.column.displayTitle,
                                            backgroundColor: backgroundColor,
                                            borderColor: Self.borderColor(for: backgroundColor),
                                            undo: undoRemoveColumn
                                        )
                                        .onHover { pauseUndoToast($0) }
                                        .padding(.horizontal, 16)
                                        .padding(.bottom, 12)
                                        .transition(.move(edge: .bottom).combined(with: .opacity))
                                        // A new removal replaces the toast rather than stacking on it.
                                        .id(removedColumn.column.id)
                                    }
                                }

                                toolbarRow(width: geometry.size.width)
                            }
                            // Under a login screen started from the deck: kept, but out of sight and reach.
                            .opacity(isLoggingIn ? 0 : 1)
                            .allowsHitTesting(!isLoggingIn)
                            .accessibilityHidden(isLoggingIn)
                        }
                        if let loginAccountKey = pendingLoginAccountKey {
                            // One account at a time; accounts already signed in pass through on their own.
                            let loginAccountLabel = accountName(loginAccountKey)
                            let loginProgress: String? = hasMultipleAccounts
                                ? (appConfig.accountKeys.firstIndex(of: loginAccountKey)).map {
                                    "Account \($0 + 1) of \(appConfig.accountKeys.count)"
                                } : nil
                            // Also when the sign-in was started from the deck, which it goes back to.
                            let skipLogin: (() -> Void)? = hasMultipleAccounts || hasShownDeck
                                ? { _ = skippedAccountKeys.insert(loginAccountKey) } : nil
                            LoginView(
                                accountKey: loginAccountKey,
                                accountLabel: loginAccountLabel,
                                progress: loginProgress,
                                onSkip: skipLogin,
                                onNeedsUser: isLaunchSplashDone ? nil : {
                                    revealedLoginAccountKey = loginAccountKey
                                },
                                isShowingAlert: $isShowingAlert,
                                alertMessage: $alertMessage,
                                loginViewMessage: $loginViewMessage
                            )
                            // A fresh web view for each account, so each one uses its own session.
                            .id(loginAccountKey)
                            .background(backgroundColor)
                        }

                    }
                    .overlay {
                        ZStack {
                            if showsLaunchSplash {
                                SplashView(
                                    columnCount: appConfig.columns.count,
                                    accountCount: appConfig.accountKeys.count)
                                .transition(.opacity)
                            }
                        }
                        .animation(
                            NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
                                ? nil : .easeOut(duration: 0.4),
                            value: showsLaunchSplash)
                    }
                    .onChange(of: showsLaunchSplash) { showing in
                        if !showing && pendingLoginAccountKey == nil { isLaunchSplashDone = true }
                    }
                    .background(deckBackground)
                    // The paper grain's origin: every bar, toast and gutter lays its tile from here.
                    .coordinateSpace(name: PaperGrain.space)
                    .sheet(isPresented: $isShowingColumnsSheet) {
                        ColumnsSheet(columns: appConfig.columns) { columns in
                            // Saving there settles the columns; the last removal can't be undone anymore.
                            hideUndoToast()
                            applyColumns(columns)
                        }
                        .environment(\.deckTypography, typography)
                        .environment(\.deckSkin, look)
                        .skinSheet()
                    }
                    .sheet(isPresented: $isShowingSkins) {
                        skinsSheet
                            .environment(\.deckTypography, typography)
                            .environment(\.deckSkin, look)
                            .skinSheet()
                    }
                    .sheet(isPresented: $isShowingReplies) {
                        RepliesSheet(tray: replyTray, accounts: replyAccounts)
                            .environment(\.deckTypography, typography)
                            .environment(\.deckSkin, look)
                            .skinSheet()
                    }
                    .sheet(isPresented: $isShowingQuickSearch) {
                        QuickOpenSheet(
                            columns: quickOpenColumns, accounts: quickSearchAccounts,
                            onGoTo: goToColumnFromQuickOpen, onSearch: addSearchColumn)
                        .environment(\.deckTypography, typography)
                        .environment(\.deckSkin, look)
                        .skinSheet()
                    }
                    .sheet(item: $renamingColumn) { column in
                        RenameColumnSheet(title: column.displayTitle) { newTitle in
                            renameColumn(column.id, to: newTitle)
                        }
                        .environment(\.deckTypography, typography)
                        .environment(\.deckSkin, look)
                        .skinSheet()
                    }
                    .background {
                        WindowFrameKeeper(restoredFrame: Self.launchWindowFrame)
                    }
                    .background {
                        if isWindowFittingEnabled {
                            WindowWidthFitter(
                                contentWidth: measuredContentWidth, hasFit: $hasFitWindowToContent,
                                fitRequestToken: fitWindowRequestToken)
                        }
                    }
                    .onPreferenceChange(ContentWidthPreferenceKey.self) { measuredContentWidth = $0 }
                    .modifier(WidthTracker(width: geometry.size.width, trackedWidth: $columnsAreaWidth))
                    .colorScheme(isDarkMode ? .dark : .light)
                    .environment(\.deckAccent, deckAccent)
                    .environment(\.deckAccentText, deckAccentText)
                    .environment(\.deckTypography, typography)
                    .environment(\.deckSkin, look)
                    .onReceive(
                        NSWorkspace.shared.notificationCenter.publisher(
                            for: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification)
                    ) { _ in accessibilityDisplayToken += 1 }
                    // The onChange modifiers for loginViewMessage, webViewMessage, and alertMessage remain unchanged.
                    .onChange(of: loginViewMessage) { loginViewMessage in
                        if let messageText = loginViewMessage,
                           let messageData = messageText.data(using: .utf8),
                           let message = try? JSONDecoder().decode(WebViewMessage.self, from: messageData) {
                            switch message.type {
                            case .userName:
                                // The login screen is showing the account that's still pending.
                                if let url = URL(string: "https://x.com/\(message.body)"),
                                   let accountKey = pendingLoginAccountKey {
                                    profileUrls[accountKey] = url
                                    // Signed in from the deck: the account's open columns still show
                                    // 𝕏's login page, so they start over in the new session.
                                    if hasShownDeck {
                                        for column in appConfig.columns
                                        where column.accountKey == accountKey && column.type != .profile
                                            && columnHasPage(column) {
                                            navigate(column, .start)
                                        }
                                    }
                                }
                            case .themeColor:
                                pageThemeDidChange(message.body)
                            case .avatar, .mediaOverlay, .downloadVideo, .replyLater:
                                break
                            }
                            // Clear it so the next account's messages register even if they repeat this one.
                            self.loginViewMessage = nil
                        }
                    }
                    .onChange(of: webViewMessage) { rawMessage in
                        if let messageText = rawMessage,
                           let messageData = messageText.data(using: .utf8),
                           let message = try? JSONDecoder().decode(WebViewMessage.self, from: messageData) {
                            switch message.type {
                            case .userName, .avatar, .replyLater:
                                // Usernames come from the login screen, one per account; WebView takes the others.
                                break
                            case .themeColor:
                                pageThemeDidChange(message.body)
                                isDarkModeUpdating = false
                            case .mediaOverlay:
                                if message.body == "close" {
                                    expandedColumnID = nil
                                } else if let id = UUID(uuidString: message.body) {
                                    expandedColumnID = id
                                }
                            case .downloadVideo:
                                startVideoDownload(message.body)
                                // Clear it, so downloading the same video again still registers.
                                self.webViewMessage = nil
                            }
                        }
                    }
                    .onChange(of: alertMessage) { message in
                        isShowingAlert = message != nil
                    }
                    .onChange(of: pendingLoginAccountKey == nil) { isDeckReady in
                        if isDeckReady {
                            hasShownDeck = true
                            revealActiveColumnAtLaunch()
                        }
                    }
                    .onAppear {
                        DispatchQueue.main.asyncAfter(deadline: .now() + 1.4) {
                            hasSplashMinimumElapsed = true
                        }
                        if pendingLoginAccountKey == nil {
                            hasShownDeck = true
                            revealActiveColumnAtLaunch()
                        }
                        deckCommands.perform = { perform($0) }
                        deckCommands.state = menuState
                    }
                    .onChange(of: menuState) { state in
                        deckCommands.state = state
                        if let index = state.activeIndex, index != savedActiveColumnIndex {
                            savedActiveColumnIndex = index
                        }
                    }
                    .onDisappear {
                        deckCommands.perform = nil
                        deckCommands.state = DeckCommands.State()
                    }
                } // End of GeometryReader
    }
}

// MARK: - Unread counts
extension ContentView {
    fileprivate func columnTitleDidChange(_ id: UUID, title: String?) {
        if pageTitles[id] != title { pageTitles[id] = title }
        updateUnreadCount(from: id)
    }

    /// Gives the column's account the count at the start of its page's title. A title without one
    /// means nothing unread, but only once the page has loaded (its title may not be 𝕏's yet).
    fileprivate func updateUnreadCount(from id: UUID) {
        guard let column = appConfig.columns.first(where: { $0.id == id }), column.isXColumn else { return }
        let title = pageTitles[id]
        let count = UnreadCount.parse(title)
        if count == nil {
            guard !loadingColumnIDs.contains(id), columnLoadErrors[id] == nil, !(title ?? "").isEmpty
            else { return }
        }
        if unreadCounts[column.accountKey] != count { unreadCounts[column.accountKey] = count }
    }

    /// The column that shows each account's count, and the count: the account's Notifications
    /// column, else its first one. Empty with Show Unread Counts off; nothing for a count of 0.
    fileprivate var unreadPillCounts: [UUID: UnreadCount] {
        guard showUnreadCounts else { return [:] }
        let xColumns = appConfig.columns.filter { $0.isXColumn }
        var pills: [UUID: UnreadCount] = [:]
        for (accountKey, count) in unreadCounts where count.count > 0 {
            let columns = xColumns.filter { $0.accountKey == accountKey }
            if let column = columns.first(where: { $0.type == .notifications }) ?? columns.first {
                pills[column.id] = count
            }
        }
        return pills
    }

    /// The Dock's badge: what every account has unread, together.
    fileprivate var dockBadge: String? {
        UnreadCount.badge(for: Array(unreadPillCounts.values))
    }

    /// The Columns menu's items: a column with the pill ends in its count, "Notifications (3)".
    fileprivate var menuColumnTitles: [String] {
        let pills = unreadPillCounts
        return appConfig.columns.map { column in
            guard let count = pills[column.id] else { return column.displayTitle }
            return "\(column.displayTitle) (\(count.label))"
        }
    }

    fileprivate func titleBarAccessibilityValue(isActive: Bool, isLoading: Bool, unread: UnreadCount?) -> String {
        let parts: [String?] = [isActive ? "Active" : nil, isLoading ? "Loading" : nil, unread.map { "\($0.label) unread" }]
        return parts.compactMap { $0 }.joined(separator: ", ")
    }

    fileprivate func titleBarHelp(_ column: AppConfig.Column) -> String {
        let help = "Click to scroll to top. Drag to move. Right-click for more."
        guard let refresh = column.refresh else { return help }
        return "\(help) \(refresh.tooltip)"
    }
}

// MARK: - Auto refresh
extension ContentView {
    /// How long a due refresh waits before trying again when the column is in use.
    private static let refreshRetryDelay: TimeInterval = 30

    /// Auto Refresh: saves how often the column reloads on its own (nil: never). Nothing reloads now.
    fileprivate func setColumnRefresh(_ id: UUID, to refresh: AppConfig.Column.Refresh?) {
        guard let index = appConfig.columns.firstIndex(where: { $0.id == id }),
              appConfig.columns[index].refresh != refresh else { return }
        appConfig.columns[index].refresh = refresh
        do {
            try AppConfig.saveColumns(appConfig.columns)
        } catch {
            alertMessage = "Couldn't save settings.json. The new Auto Refresh setting will be lost when the app quits."
        }
    }

    fileprivate func autoRefreshMenu(for column: AppConfig.Column) -> some View {
        Menu("Auto Refresh") {
            autoRefreshItem("Off", refresh: nil, column: column)
            ForEach(AppConfig.Column.Refresh.allCases, id: \.self) { refresh in
                autoRefreshItem(refresh.title, refresh: refresh, column: column)
            }
        }
    }

    private func autoRefreshItem(
        _ title: String, refresh: AppConfig.Column.Refresh?, column: AppConfig.Column
    ) -> some View {
        Toggle(title, isOn: Binding(
            get: { column.refresh == refresh },
            set: { _ in setColumnRefresh(column.id, to: refresh) }
        ))
    }

    /// Each auto-refreshing column's interval, so the timers restart when one changes.
    fileprivate var refreshPlan: [UUID: AppConfig.Column.Refresh] {
        var plan: [UUID: AppConfig.Column.Refresh] = [:]
        for column in appConfig.columns {
            if let refresh = column.refresh { plan[column.id] = refresh }
        }
        return plan
    }

    /// Starts a timer for each column that refreshes on its own and has none for its interval yet,
    /// and drops the timers of columns that no longer do (or are gone).
    fileprivate func updateRefreshTimers() {
        let plan = refreshPlan
        for id in Array(refreshTimers.keys) where plan[id] == nil {
            refreshTimers[id] = nil
        }
        for (id, refresh) in plan where refreshTimers[id]?.refresh != refresh {
            scheduleRefresh(id, refresh: refresh, after: refresh.interval)
        }
    }

    /// Replaces the column's timer; the one it replaces does nothing when it goes off.
    private func scheduleRefresh(_ id: UUID, refresh: AppConfig.Column.Refresh, after delay: TimeInterval) {
        refreshTimerToken += 1
        let timer = AutoRefreshTimer(refresh: refresh, token: refreshTimerToken)
        refreshTimers[id] = timer
        DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
            guard refreshTimers[id] == timer else { return }
            autoRefreshIsDue(id)
        }
    }

    /// The column's timer went off. When nothing around it is in use, asks its page whether it's
    /// at the top with nothing being typed (`idleCheckDidFinish`); until a refresh happens, it
    /// tries again every 30 seconds.
    private func autoRefreshIsDue(_ id: UUID) {
        guard let column = appConfig.columns.first(where: { $0.id == id }), let refresh = column.refresh
        else { return }
        scheduleRefresh(id, refresh: refresh, after: Self.refreshRetryDelay)
        if canAutoRefresh(column) {
            navigate(column, .checkIdle)
        }
    }

    /// The page answered: it reloads (as Reload Column does) if it's idle and still nothing around
    /// it is in use, and its next refresh is a whole interval away.
    fileprivate func idleCheckDidFinish(_ id: UUID, isIdle: Bool) {
        guard isIdle, let column = appConfig.columns.first(where: { $0.id == id }),
              let refresh = column.refresh, canAutoRefresh(column) else { return }
        navigate(column, .start)
        scheduleRefresh(id, refresh: refresh, after: refresh.interval)
    }

    /// Whether the window is on screen and the column isn't in use: not the active column, not
    /// loading, no error card, at its own page, and no photo or video fills the window.
    private func canAutoRefresh(_ column: AppConfig.Column) -> Bool {
        let id = column.id
        let isDeckIdle = Self.isDeckWindowVisible && pendingLoginAccountKey == nil
            && expandedColumnID == nil && draggingColumnID == nil
        let isColumnIdle = activeColumn?.id != id && !loadingColumnIDs.contains(id)
            && !columnsThatCanGoBack.contains(id)
        let hasNoProblem = columnLoadErrors[id] == nil && !stoppedColumnIDs.contains(id)
        return isDeckIdle && isColumnIdle && hasNoProblem && columnHasPage(column)
    }

    /// Not minimized, and the app isn't hidden.
    private static var isDeckWindowVisible: Bool {
        guard !NSApp.isHidden else { return false }
        return NSApp.windows.contains { $0.canBecomeMain && $0.isVisible && !$0.isMiniaturized }
    }
}

// MARK: - Appearance
extension ContentView {
    /// How long macOS's appearance has to stay changed before Match System follows it.
    private static let systemAppearanceDebounce: TimeInterval = 2
    /// How soon after switching the pages back a page's theme can make Match System do it again.
    private static let pageAppearanceCorrectionInterval: TimeInterval = 60

    /// Why the Appearance switch can't be used now (a theme or a locked skin sets 𝕏's mode), or nil.
    fileprivate var appearanceLockName: String? { look.appearanceLockName }

    /// macOS switched between light and dark (or Auto did).
    fileprivate static let systemAppearanceChanges: AnyPublisher<Void, Never> = Publishers.Merge(
        DistributedNotificationCenter.default()
            .publisher(for: Notification.Name("AppleInterfaceThemeChangedNotification"))
            .map { _ in () },
        NSApplication.shared.publisher(for: \.effectiveAppearance, options: [.new])
            .map { _ in () }
    )
    .receive(on: DispatchQueue.main)
    .eraseToAnyPublisher()

    /// The toolbar's switch: choosing light or dark there leaves Match System.
    fileprivate var appearanceSwitchBinding: Binding<Bool> {
        Binding(get: { isDarkMode }, set: { setAppearance($0 ? .dark : .light) })
    }

    fileprivate var appearanceSwitchHelp: String {
        if let lock = appearanceLockName { return "Set by the \(lock)" }
        if appearanceMode == .system { return "Matching the system (right-click for options)" }
        return isDarkMode ? "Switch to light mode" : "Switch to dark mode"
    }

    /// Light, Dark and Match System, for the switch's right-click menu.
    fileprivate func appearanceMenuItems() -> some View {
        ForEach(AppearanceMode.allCases, id: \.self) { mode in
            Toggle(mode.title, isOn: Binding(
                get: { appearanceMode == mode },
                set: { _ in setAppearance(mode) }
            ))
            .disabled(appearanceLockName != nil)
        }
    }

    fileprivate func setAppearance(_ mode: AppearanceMode) {
        appearanceMode = mode
        // A theme or locked skin keeps 𝕏 in its own mode; the setting applies again without one.
        guard appearanceLockName == nil else { return }
        switch mode {
        case .light: isDarkMode = false
        case .dark: isDarkMode = true
        case .system: isDarkMode = AppearanceMode.systemIsDark
        }
    }

    /// Sets 𝕏's night_mode cookie in every column and reloads them (the toolbar's switch, Match
    /// System, or a page's own theme).
    fileprivate func applyDarkMode(_ isDark: Bool) {
        // Light or Dark follows what the pages report, as the switch always has (not the mode a
        // theme switched to).
        if appearanceMode != .system && appearanceLockName == nil {
            let mode: AppearanceMode = isDark ? .dark : .light
            if appearanceMode != mode { appearanceMode = mode }
        }
        scriptExecutionRequest = Self.setNightModeCookieScript(isDarkMode: isDark)
        scriptExecutionToken += 1
        backgroundColor = currentTheme.background.map { Color(hex: $0) }
            ?? Self.defaultBackgroundColor(isDarkMode: isDark)
        isDarkModeUpdating = true
        let requestToken = scriptExecutionToken
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.darkModeUpdateTimeout) {
            if scriptExecutionToken == requestToken {
                isDarkModeUpdating = false
            }
        }
    }

    /// A page reported its theme color (𝕏's, or the theme's background, which applyTheme.js keeps
    /// there). With Match System or a theme, a mode that differs from the one needed is switched
    /// back after the usual wait.
    fileprivate func pageThemeDidChange(_ hex: String) {
        let color = Color(hex: hex)
        backgroundColor = color
        let theme = currentTheme
        // A themed page's background says nothing about 𝕏's mode (Sepia is light, not white).
        let isThemed = theme.background?.caseInsensitiveCompare(hex.trimmingCharacters(in: .whitespaces)) == .orderedSame
        isDarkMode = isThemed ? theme.isDark == true : color != Color.white
        scheduleSystemAppearanceCheck(fromPage: true)
    }

    /// The mode the deck keeps on its own: the theme's, or macOS's with Match System. Nil when it's
    /// the Light or Dark chosen.
    private var requiredDarkMode: Bool? {
        if let isDark = look.lockedDarkMode { return isDark }
        return appearanceMode == .system ? AppearanceMode.systemIsDark : nil
    }

    /// Match System (or a theme): once macOS's appearance has stayed the same for 2 seconds,
    /// switches to the mode needed.
    fileprivate func scheduleSystemAppearanceCheck(fromPage: Bool = false) {
        guard appearanceMode == .system || appearanceLockName != nil else { return }
        // A change of macOS's appearance stays one even if pages report their theme meanwhile.
        let isFromPage = fromPage && (pendingAppearanceCheckIsFromPage ?? true)
        pendingAppearanceCheckIsFromPage = isFromPage
        appearanceCheckToken += 1
        let token = appearanceCheckToken
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.systemAppearanceDebounce) {
            guard appearanceCheckToken == token else { return }
            pendingAppearanceCheckIsFromPage = nil
            followSystemAppearance(fromPage: isFromPage)
        }
    }

    /// Only when it actually changes the deck; while the pages are still switching, waits again.
    private func followSystemAppearance(fromPage: Bool) {
        guard let isDark = requiredDarkMode, isDark != isDarkMode else { return }
        if isDarkModeUpdating {
            scheduleSystemAppearanceCheck(fromPage: fromPage)
            return
        }
        if fromPage {
            if let last = lastPageAppearanceCorrection,
               Date().timeIntervalSince(last) < Self.pageAppearanceCorrectionInterval { return }
            lastPageAppearanceCorrection = Date()
        }
        isDarkMode = isDark
    }
}

/// The deck's accent (the chosen one, or the theme's), for the views inside it.
private struct DeckAccentKey: EnvironmentKey {
    static let defaultValue = Color(hex: DeckTheme.x.brand)
}

/// The deck's accent for text and lines (links, rings, the active column's line, progress bars):
/// the accent, or a darker shade where it's too light to read on the deck's background.
private struct DeckAccentTextKey: EnvironmentKey {
    static let defaultValue = Color(hex: AccentContrast.limeText)
}

extension EnvironmentValues {
    var deckAccent: Color {
        get { self[DeckAccentKey.self] }
        set { self[DeckAccentKey.self] = newValue }
    }

    var deckAccentText: Color {
        get { self[DeckAccentTextKey.self] }
        set { self[DeckAccentTextKey.self] = newValue }
    }
}

// MARK: - Skins
extension ContentView {
    /// What the user changed in each skin, validated.
    fileprivate var skinCustom: [String: SkinCustomization] { SkinSettings.decode(skinCustomJSON) }

    /// The resolved look: skin, variant, theme, accent, typography, post font, extras and chrome.
    fileprivate var look: DeckLook {
        _ = accessibilityDisplayToken
        return DeckLook.current(skinID: skinID, customJSON: skinCustomJSON, isDarkMode: isDarkMode)
    }

    fileprivate var currentTheme: DeckTheme { look.theme }

    /// The accent the user chose for this skin, if any.
    fileprivate var chosenAccent: String? { look.accent }

    /// The accent of the deck's own views: the chosen one, or the theme's (the lime for 𝕏 Default).
    fileprivate var deckAccentHex: String { chosenAccent ?? currentTheme.brand }

    /// For fills (the unread pill, selected rows), with `textOnFill` on top.
    fileprivate var deckAccent: Color { Color(hex: deckAccentHex) }

    /// For text and lines in the accent color, readable on the deck's background.
    fileprivate var deckAccentText: Color {
        let text = AccentContrast.accentText(deckAccentHex, backgroundLuminance: backgroundColor.relativeLuminance)
        return Color(hex: text ?? deckAccentHex)
    }

    /// The page's background and text for the theme and 𝕏's mode.
    fileprivate var pageColors: (background: String, foreground: String) {
        currentTheme.pageColors(isDarkMode: isDarkMode)
    }

    /// The accent the pages get: the chosen one; with none, the lime under 𝕏 Default (other themes
    /// keep their own brand, so nil).
    fileprivate var pageAccent: String? {
        chosenAccent ?? (currentTheme.id == DeckTheme.x.id ? DeckTheme.x.brand : nil)
    }

    /// A readable shade of `pageAccent` for links and accent text on the page, when it needs one.
    /// Changes with 𝕏's mode under 𝕏 Default (the lime needs it on light pages only).
    fileprivate var pageAccentText: String? {
        pageAccent.flatMap { AccentContrast.accentText($0, on: pageColors.background) }
    }

    /// Picks the theme on a page; each 𝕏 column runs it at every load and whenever it changes.
    fileprivate var themeScript: String {
        WebViewConfigurations.setThemeScript(theme: currentTheme.id, accent: pageAccent, accentText: pageAccentText)
    }

    /// Picks the skin's treatment of the page, like `themeScript`.
    fileprivate var skinScript: String {
        WebViewConfigurations.setSkinScript(treatment: look.pageTreatment, flags: look.pageFlags)
    }

    /// The outline a column's skeleton shows while its page loads.
    fileprivate static func skeletonKind(for column: AppConfig.Column) -> WebViewConfigurations.SkeletonKind {
        switch column.type {
        case .forYou, .following: return .timeline
        case .notifications: return .notifications
        case .search: return .explore
        case .profile: return .profile
        case .custom:
            guard column.isXColumn else { return .page }
            if column.searchQuery != nil { return .search }
            let path = column.url.flatMap { URL(string: $0) }?.path() ?? ""
            let segments = path.split(separator: "/")
            guard segments.count == 1, let segment = segments.first else { return .timeline }
            return xPageKinds[segment.lowercased()] ?? .profile
        }
    }

    /// 𝕏 pages with a one-segment path that aren't profiles, and the outline they get (the same
    /// list as the Electron edition).
    private static let xPageKinds: [String: WebViewConfigurations.SkeletonKind] = [
        "home": .timeline, "notifications": .notifications, "explore": .explore, "search": .explore,
        "messages": .page, "settings": .page, "i": .timeline, "compose": .page, "login": .page,
        "logout": .page, "signup": .page,
    ]

    /// The skeleton's call for a column: its kind, the page's colors, and a delay that ripples the
    /// shimmer across the columns (0.12 s each, at most 1 s).
    fileprivate func skeletonScript(for column: AppConfig.Column) -> WebViewConfigurations.OnLoadScript {
        let index = appConfig.columns.firstIndex { $0.id == column.id } ?? 0
        let colors = pageColors
        return .showSkeleton(
            kind: Self.skeletonKind(for: column), background: colors.background, foreground: colors.foreground,
            delay: min(Double(index) * 0.12, 1))
    }

    fileprivate var typography: DeckTypography { look.typography }

    fileprivate var postFont: PostFont { look.postFont }

    /// Picks the Post Font on a page, like `themeScript` (cached: the same font is the same string).
    fileprivate var postFontScript: String {
        WebViewConfigurations.setPostFontScript(id: postFont.id)
    }

    fileprivate var skinsSheet: some View {
        SkinsSheet(
            look: look, custom: skinCustom, isDarkMode: isDarkMode,
            onSelectSkin: { setSkin($0) },
            onSelectVariant: { setVariant($0) },
            onSetExtra: { id, isOn in editCustomization { $0.extras = Self.extrasSetting(id, isOn, in: $0, look: look) } },
            onSelectTheme: { setTheme($0?.id) },
            onSelectAccent: { hex in editCustomization { $0.accent = DeckAccent.saved(hex) } },
            onSelectTypography: { setTypography($0?.id) },
            onSelectPostFont: { setPostFont($0?.id) },
            onReset: resetSkin)
    }

    /// Changes the current skin's customization; what ends up equal to the skin's defaults is dropped.
    fileprivate func editCustomization(_ change: (inout SkinCustomization) -> Void) {
        var custom = skinCustom
        let current = look
        var entry = custom[current.skin.id] ?? SkinCustomization()
        change(&entry)
        if entry.variant == current.skin.variants.first?.id { entry.variant = nil }
        if entry.typography == current.defaultTypographyID { entry.typography = nil }
        if entry.postFont == current.defaultPostFontID { entry.postFont = nil }
        custom[current.skin.id] = entry.validated(for: current.skin)
        skinCustomJSON = SkinSettings.encode(custom)
        followLookAppearance()
    }

    /// The extras with one changed, leaving out those back at the skin's default.
    fileprivate static func extrasSetting(
        _ id: String, _ isOn: Bool, in entry: SkinCustomization, look: DeckLook
    ) -> [String: Bool]? {
        var extras = entry.extras ?? [:]
        let defaultValue = look.skin.extras.first { $0.id == id }?.isOn
        extras[id] = isOn == defaultValue ? nil : isOn
        return extras.isEmpty ? nil : extras
    }

    fileprivate func setSkin(_ id: String) {
        guard let skin = SkinCatalog.shared.skin(id), skin.id != skinID else { return }
        skinID = skin.id
        followLookAppearance()
    }

    /// A locked skin's variant is saved; a Day/Night skin's follows Appearance, so picking Day or
    /// Night sets it (as the Appearance switch does).
    fileprivate func setVariant(_ id: String) {
        let skin = look.skin
        guard let variant = skin.variants.first(where: { $0.id == id }) else { return }
        if skin.followsAppearance {
            if let isDark = variant.isDark, look.appearanceLockName == nil { setAppearance(isDark ? .dark : .light) }
        } else {
            editCustomization { $0.variant = variant.id }
        }
    }

    /// nil: the skin's own theme. The pages change in place; only a theme that needs 𝕏's other mode
    /// reloads them (through the dark-mode switch, leaving the Appearance setting as it was).
    fileprivate func setTheme(_ id: String?) {
        editCustomization { $0.theme = id == look.defaultThemeID ? nil : id }
    }

    fileprivate func setTypography(_ id: String?) {
        editCustomization { $0.typography = id }
    }

    fileprivate func setPostFont(_ id: String?) {
        editCustomization { $0.postFont = id }
    }

    /// Reset to Skin Defaults: the current skin's customization goes; other skins keep theirs.
    fileprivate func resetSkin() {
        var custom = skinCustom
        custom[look.skin.id] = nil
        skinCustomJSON = SkinSettings.encode(custom)
        followLookAppearance()
    }

    /// After the look changed: a look that sets 𝕏's mode switches to it; otherwise the Appearance
    /// setting is in charge again.
    fileprivate func followLookAppearance() {
        if let isDark = look.lockedDarkMode {
            if isDark != isDarkMode { isDarkMode = isDark }
        } else {
            setAppearance(appearanceMode)
        }
    }
}

/// Where a title bar is in the row: its position, x offset and width (Béton's labels, Candy's colors).
private struct TitleBarPlace {
    let position: Int
    let x: CGFloat
    let width: CGFloat
}

/// A column's pending auto refresh: the interval it was started for, and a token that a newer timer
/// (or none at all) makes stale.
private struct AutoRefreshTimer: Equatable {
    let refresh: AppConfig.Column.Refresh
    let token: Int
}

/// An account's unread count on its column's title bar, right after the title.
private struct UnreadPill: View {
    @Environment(\.deckAccent) private var deckAccent
    @Environment(\.deckTypography) private var typography
    @Environment(\.deckSkin) private var look
    let count: UnreadCount

    var body: some View {
        if look.isNone {
            plain
        } else {
            skinned
        }
    }

    /// `pill.*`: fill (Glasshouse's orb), text, border, shadow and height.
    private var skinned: some View {
        let height = look.number("pill.height", 16)
        let radius = look.pillRadius
        let border = look.token("pill.border")
        let isOrb = look.string("pill.fill") == "orb"
        return Text(count.label)
            .font(typography.numeric(size: 11, weight: .semibold))
            .foregroundColor(look.color("pill.fg") ?? look.hexColor("onBrand"))
            .lineLimit(1)
            .padding(.horizontal, 5)
            .frame(minWidth: height)
            .frame(height: height)
            .background(SkinFill(paint: look.paint("pill.fill"), radius: radius))
            .overlay(
                RoundedRectangle(cornerRadius: radius).strokeBorder(
                    look.color(value: border["color"]) ?? .clear, lineWidth: CGFloat(border["width"].number ?? 0)))
            .skinShadows(look.shadows("pill.shadow"), radius: radius)
            .shadow(color: isOrb && !look.increaseContrast ? (look.glassColor("orb.glow") ?? .clear) : .clear, radius: 4)
            .fixedSize()
            .accessibilityHidden(true)
    }

    private var plain: some View {
        Text(count.label)
            .font(typography.numeric(size: 11, weight: .semibold))
            .foregroundColor(deckAccent.textOnFill)
            .lineLimit(1)
            .padding(.horizontal, 5)
            .frame(minWidth: 16)
            .frame(height: 16)
            .background(Capsule().fill(deckAccent))
            .fixedSize()
            // The title bar says it in its accessibility value instead.
            .accessibilityHidden(true)
    }
}

/// When a column whose page process died reloads on its own: unless it already did in the last
/// minute, so a page that keeps dying doesn't reload in a loop.
enum ColumnRecovery {
    static let window: TimeInterval = 60

    static func shouldAutoRecover(lastRecoveryAt: Date?, now: Date) -> Bool {
        guard let lastRecoveryAt else { return true }
        return now.timeIntervalSince(lastRecoveryAt) >= window
    }
}

/// A column taken out with Remove Column and where it was, so Undo can put it back.
private struct RemovedColumn: Equatable {
    let column: AppConfig.Column
    let index: Int
}

/// A column's right edge in the row, where its resize handle goes.
private struct ColumnEdge: Identifiable {
    let column: AppConfig.Column
    let x: CGFloat
    var id: UUID { column.id }
}

/// An edge drag in progress (widths before zoom).
private struct ColumnResize: Equatable {
    let columnID: UUID
    /// Every column's width when the drag began; the others keep theirs until the drop.
    let widthsAtStart: [UUID: CGFloat]
    let startWidth: CGFloat
    /// The width the column has without a width of its own, which the drag snaps to.
    let defaultWidth: CGFloat
    var width: CGFloat
    /// Snapped to the default width: letting go there removes the column's `width`.
    var isAtDefault: Bool
}

/// The resize handle on a column's right edge: an invisible strip, as tall as the column, that
/// shows the resize cursor and an accent line on hover, follows a drag and resets on double-click.
/// It's an AppKit view, not a SwiftUI gesture: placed above the columns, AppKit's hit-testing gives
/// it the mouse even over a WKWebView (whose own tracking would otherwise keep the cursor and the
/// clicks), and the title bar's move drag never sees these events.
private struct ColumnResizeHandle: NSViewRepresentable {
    var isResizing: Bool
    /// The deck's accent, for the line shown on hover.
    var accent: NSColor
    /// The pointer's horizontal travel since the mouse went down, in points.
    var onChanged: (CGFloat) -> Void
    var onEnded: () -> Void
    var onReset: () -> Void

    func makeNSView(context: Context) -> HandleView {
        HandleView()
    }

    func updateNSView(_ view: HandleView, context: Context) {
        view.onChanged = onChanged
        view.onEnded = onEnded
        view.onReset = onReset
        view.isResizing = isResizing
        view.accent = accent
    }

    final class HandleView: NSView {
        var onChanged: ((CGFloat) -> Void)?
        var onEnded: (() -> Void)?
        var onReset: (() -> Void)?
        var isResizing = false {
            didSet { updateLine() }
        }
        var accent = NSColor.controlAccentColor {
            didSet { if accent != oldValue { updateLine() } }
        }
        private var isHovering = false {
            didSet { updateLine() }
        }
        /// Where the mouse went down (window coordinates, which don't move with the column).
        private var dragStartX: CGFloat?
        private var hasDragged = false
        /// The column's border under the handle, in the accent color and 2 points wide.
        private let line = CALayer()

        override init(frame frameRect: NSRect) {
            super.init(frame: frameRect)
            wantsLayer = true
            line.isHidden = true
            layer?.addSublayer(line)
        }

        required init?(coder: NSCoder) {
            fatalError("init(coder:) has not been implemented")
        }

        override var isFlipped: Bool { true }
        override var mouseDownCanMoveWindow: Bool { false }
        override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

        override func layout() {
            super.layout()
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            line.frame = CGRect(x: bounds.midX - 1, y: 0, width: 2, height: bounds.height)
            CATransaction.commit()
        }

        private func updateLine() {
            CATransaction.begin()
            CATransaction.setDisableActions(true)
            line.backgroundColor = accent.cgColor
            line.isHidden = !(isHovering || isResizing)
            CATransaction.commit()
        }

        override func viewDidChangeEffectiveAppearance() {
            super.viewDidChangeEffectiveAppearance()
            updateLine()
        }

        override func resetCursorRects() {
            addCursorRect(bounds, cursor: .resizeLeftRight)
        }

        private var trackingArea: NSTrackingArea?

        override func updateTrackingAreas() {
            super.updateTrackingAreas()
            if let trackingArea { removeTrackingArea(trackingArea) }
            let area = NSTrackingArea(
                rect: .zero,
                options: [.mouseEnteredAndExited, .mouseMoved, .cursorUpdate, .activeInKeyWindow, .inVisibleRect],
                owner: self)
            addTrackingArea(area)
            trackingArea = area
        }

        override func mouseEntered(with event: NSEvent) {
            isHovering = true
            NSCursor.resizeLeftRight.set()
        }

        override func mouseExited(with event: NSEvent) {
            isHovering = false
            if dragStartX == nil { NSCursor.arrow.set() }
        }

        // The web view below also tracks the mouse and sets its own cursor; set it back on every move.
        override func mouseMoved(with event: NSEvent) {
            NSCursor.resizeLeftRight.set()
        }

        override func cursorUpdate(with event: NSEvent) {
            NSCursor.resizeLeftRight.set()
        }

        override func mouseDown(with event: NSEvent) {
            if event.clickCount == 2 {
                dragStartX = nil
                hasDragged = false
                onReset?()
                return
            }
            dragStartX = event.locationInWindow.x
            hasDragged = false
        }

        override func mouseDragged(with event: NSEvent) {
            guard let dragStartX else { return }
            hasDragged = true
            NSCursor.resizeLeftRight.set()
            onChanged?(event.locationInWindow.x - dragStartX)
        }

        override func mouseUp(with event: NSEvent) {
            if dragStartX != nil, hasDragged {
                onEnded?()
            }
            dragStartX = nil
            hasDragged = false
            if !isHovering { NSCursor.arrow.set() }
        }
    }
}

/// The title bar's width actions for VoiceOver (as the Width menu).
private struct WidthAccessibilityActions: ViewModifier {
    let makeWider: () -> Void
    let makeNarrower: () -> Void
    let resetWidth: () -> Void

    func body(content: Content) -> some View {
        content
            .accessibilityAction(named: "Make Wider", makeWider)
            .accessibilityAction(named: "Make Narrower", makeNarrower)
            .accessibilityAction(named: "Reset Width", resetWidth)
    }
}

/// Keeps `trackedWidth` equal to `width` (a width from the layout that commands need outside it).
private struct WidthTracker: ViewModifier {
    let width: CGFloat
    @Binding var trackedWidth: CGFloat

    func body(content: Content) -> some View {
        content
            .onAppear { trackedWidth = width }
            .onChange(of: width) { trackedWidth = $0 }
    }
}

/// "Removed “Name”  Undo", floating above the toolbar for a few seconds after Remove Column.
private struct UndoRemoveToast: View {
    @Environment(\.deckAccentText) private var deckAccentText
    @Environment(\.deckTypography) private var typography
    @Environment(\.deckSkin) private var look
    let title: String
    let backgroundColor: Color
    let borderColor: Color
    let undo: () -> Void

    var body: some View {
        if look.isNone {
            plain
        } else {
            skinned
        }
    }

    /// `toast.*`: the panel, its text and the Undo action's color.
    private var skinned: some View {
        HStack(spacing: 14) {
            Text("Removed “\(title)”")
                .font(typography.display(size: 13, fallback: .system(size: 13)))
                .lineLimit(1)
                .truncationMode(.middle)
            Button(action: undo) {
                Text("Undo")
                    .font(typography.control(size: 13, weight: .semibold, fallback: .system(size: 13, weight: .semibold)))
                    .underline(look.token("toast.undo.underline").bool == true)
                    .foregroundColor(look.color("toast.undo.color") ?? look.hexColor("accent2"))
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .onHover { inside in
                (inside ? NSCursor.pointingHand : NSCursor.arrow).set()
            }
        }
        .font(.system(size: 13))
        .foregroundColor(look.color("toast.fg") ?? look.fg)
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .modifier(SkinPanel(token: "toast", radius: look.cardRadius))
        .frame(maxWidth: 420)
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .contain)
    }

    private var plain: some View {
        HStack(spacing: 14) {
            Text("Removed “\(title)”")
                .font(typography.display(size: 13, fallback: .system(size: 13)))
                .lineLimit(1)
                .truncationMode(.middle)
            Button(action: undo) {
                Text("Undo")
                    .fontWeight(.semibold)
                    .foregroundColor(deckAccentText)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .onHover { inside in
                (inside ? NSCursor.pointingHand : NSCursor.arrow).set()
            }
        }
        .font(.system(size: 13))
        .padding(.horizontal, 14)
        .padding(.vertical, 8)
        .background(
            RoundedRectangle(cornerRadius: 8)
                .fill(backgroundColor)
                .shadow(color: .black.opacity(0.18), radius: 10, x: 0, y: 4)
        )
        .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(borderColor, lineWidth: 1))
        .frame(maxWidth: 420)
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityElement(children: .contain)
    }
}

/// A video download of this session.
struct VideoDownload: Identifiable {
    enum State: String {
        case downloading, done, failed
    }

    let id = UUID()
    let url: URL
    var fileName: String
    var state: State = .downloading
    var completedBytes: Int64 = 0
    /// Unknown (0 or less) until the server sends the size.
    var totalBytes: Int64 = 0
    var fileURL: URL? = nil

    var fraction: Double? {
        totalBytes > 0 ? min(1, Double(completedBytes) / Double(totalBytes)) : nil
    }

    /// The share done of all the given downloads together, or nil while a size is unknown.
    static func combinedFraction(of downloads: [VideoDownload]) -> Double? {
        guard downloads.allSatisfy({ $0.totalBytes > 0 }) else { return nil }
        let total = downloads.reduce(Int64(0)) { $0 + $1.totalBytes }
        let done = downloads.reduce(Int64(0)) { $0 + $1.completedBytes }
        return total > 0 ? min(1, Double(done) / Double(total)) : nil
    }

    /// "45% · 12 of 40 MB", or just the megabytes so far while the size is unknown.
    static func progressText(of downloads: [VideoDownload]) -> String {
        let done = downloads.reduce(Int64(0)) { $0 + $1.completedBytes }
        let formatter = ByteCountFormatter()
        formatter.countStyle = .file
        guard let fraction = combinedFraction(of: downloads) else { return formatter.string(fromByteCount: done) }
        let total = downloads.reduce(Int64(0)) { $0 + $1.totalBytes }
        return "\(Int((fraction * 100).rounded()))% · \(formatter.string(fromByteCount: done)) of \(formatter.string(fromByteCount: total))"
    }
}

/// Downloads 𝕏 videos (only from 𝕏's video server) into the Downloads folder.
enum VideoDownloader {
    private struct Request: Decodable {
        let url: String
        let name: String
    }

    /// The video address and a safe file name from a download button's message.
    static func request(from body: String) -> (URL, String)? {
        guard let data = body.data(using: .utf8),
              let request = try? JSONDecoder().decode(Request.self, from: data),
              let url = URL(string: request.url), url.scheme == "https", url.host() == "video.twimg.com"
        else { return nil }
        let allowed = CharacterSet.alphanumerics.union(CharacterSet(charactersIn: "-_"))
        let name = String(String.UnicodeScalarView(request.name.unicodeScalars.filter { allowed.contains($0) }))
        return (url, "x-" + (name.isEmpty ? "video" : String(name.prefix(80))))
    }

    /// Downloads the video, reporting the bytes received so far and the total (0 or less while
    /// unknown), and moves it into the Downloads folder.
    static func download(
        _ url: URL, baseName: String, progress: @escaping (Int64, Int64) -> Void
    ) async throws -> URL {
        try await withCheckedThrowingContinuation { continuation in
            var observation: NSKeyValueObservation?
            var lastReported = Date.distantPast
            let task = URLSession.shared.downloadTask(with: url) { temporaryFile, response, error in
                observation?.invalidate()
                do {
                    if let error { throw error }
                    guard let temporaryFile, (response as? HTTPURLResponse)?.statusCode == 200 else {
                        throw URLError(.badServerResponse)
                    }
                    // The temporary file is deleted when this handler returns, so move it now.
                    continuation.resume(returning: try moveToDownloads(temporaryFile, baseName: baseName))
                } catch {
                    continuation.resume(throwing: error)
                }
            }
            observation = task.observe(\.countOfBytesReceived) { task, _ in
                // About ten updates a second is plenty for a progress bar.
                let now = Date()
                guard now.timeIntervalSince(lastReported) > 0.1 else { return }
                lastReported = now
                progress(task.countOfBytesReceived, task.countOfBytesExpectedToReceive)
            }
            task.resume()
        }
    }

    private static func moveToDownloads(_ temporaryFile: URL, baseName: String) throws -> URL {
        let folder = try FileManager.default.url(
            for: .downloadsDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        var destination = folder.appending(path: baseName + ".mp4")
        var copy = 1
        while FileManager.default.fileExists(atPath: destination.path(percentEncoded: false)) {
            copy += 1
            destination = folder.appending(path: "\(baseName) (\(copy)).mp4")
        }
        try FileManager.default.moveItem(at: temporaryFile, to: destination)
        return destination
    }
}

/// Every keyboard shortcut of the deck, from the toolbar's "?" button or ⌘/.
private struct KeyboardShortcutsView: View {
    /// ⌘F only does something when settings.json sets a fixed columnWidth.
    let showsFitWindow: Bool
    @Environment(\.deckTypography) private var typography

    private var shortcuts: [(action: String, keys: String)] {
        [
            ("Go to column 1–9", "⌘1 … ⌘9"),
            ("Next / previous column", "⌃Tab / ⌃⇧Tab"),
            ("Back in the active column", "⌘["),
            ("Reload the active column", "⇧⌘R"),
            ("Move the active column", "⌥⌘← / ⌥⌘→"),
            ("Zoom in / out", "⌘+ / ⌘−"),
            ("Reset zoom", "⌘0"),
            ("Refresh all columns", "⌘R"),
            showsFitWindow ? ("Fit window to columns", "⌘F") : nil,
            ("Edit columns", "⌘E"),
            ("Go to column or search", "⌘K"),
            ("Open settings folder", "⌘,"),
            ("Keyboard shortcuts", "⌘/"),
        ].compactMap { $0 }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            SkinHeading("Keyboard Shortcuts", size: 13, fallback: .headline)
            Grid(alignment: .leading, horizontalSpacing: 24, verticalSpacing: 6) {
                ForEach(shortcuts, id: \.action) { shortcut in
                    GridRow {
                        Text(shortcut.action)
                            .font(typography.text(size: 13, fallback: .system(size: 13)))
                        Text(shortcut.keys)
                            .monospacedDigit()
                            .foregroundColor(.secondary)
                            .gridColumnAlignment(.trailing)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            Divider()
            VStack(alignment: .leading, spacing: 4) {
                Text("Click a column's title bar to scroll it to the top.")
                Text("Drag a title bar to move the column; right-click it for more.")
            }
            .font(typography.text(size: 10, fallback: .caption))
            .foregroundColor(.secondary)
            .fixedSize(horizontal: false, vertical: true)
        }
        .font(.system(size: 13))
        .padding(16)
        .frame(width: 340)
    }
}

/// A thin indeterminate bar along a column's title bar while its page loads. Still, at half
/// opacity, when the user asked macOS to reduce motion.
private struct ColumnLoadingBar: View {
    @Environment(\.deckAccentText) private var deckAccent
    private static let height: CGFloat = 2
    private static let period: TimeInterval = 1.2

    var body: some View {
        if NSWorkspace.shared.accessibilityDisplayShouldReduceMotion {
            Rectangle()
                .fill(deckAccent)
                .opacity(0.5)
                .frame(height: Self.height)
                .accessibilityHidden(true)
        } else {
            TimelineView(.animation) { timeline in
                let phase = timeline.date.timeIntervalSinceReferenceDate
                    .truncatingRemainder(dividingBy: Self.period) / Self.period
                GeometryReader { geometry in
                    let segment = geometry.size.width * 0.3
                    Rectangle()
                        .fill(deckAccent)
                        .frame(width: segment)
                        .offset(x: (geometry.size.width + segment) * phase - segment)
                }
            }
            .frame(height: Self.height)
            .clipped()
            .accessibilityHidden(true)
        }
    }
}

/// Covers a column whose page failed to load or stopped, with the reason and a way to try again.
private struct ColumnLoadErrorView: View {
    let title: String
    let message: String
    let buttonTitle: String
    let backgroundColor: Color
    let secondaryTextColor: Color
    let retry: () -> Void
    @Environment(\.deckTypography) private var typography
    @Environment(\.deckSkin) private var look

    var body: some View {
        if look.isNone {
            plain
        } else {
            skinned
        }
    }

    /// `errorCard.*`: a card with the error's title color, a decorative prefix and the skin's button.
    private var skinned: some View {
        VStack(spacing: 10) {
            Image(systemName: "exclamationmark.triangle")
                .font(.system(size: 28))
                .foregroundColor(look.color("errorCard.titleColor") ?? .orange)
                .accessibilityHidden(true)
            HStack(spacing: 0) {
                if let prefix = look.string("errorCard.titlePrefix") {
                    Text(prefix).accessibilityHidden(true)
                }
                Text(title)
            }
            .font(typography.display(size: 13, fallback: .headline))
            .foregroundColor(look.color("errorCard.titleColor") ?? look.fg)
            Text(message)
                .font(typography.text(size: 12, fallback: .system(size: 12)))
                .foregroundColor(look.hexColor("text"))
                .multilineTextAlignment(.center)
                .lineLimit(3)
            Button(buttonTitle, action: retry)
                .skinButton(.primary)
                .padding(.top, 4)
        }
        .padding(20)
        .modifier(SkinPanel(token: "errorCard", radius: look.cardRadius))
        .frame(maxWidth: 280)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(look.bg)
        .accessibilityElement(children: .contain)
    }

    private var plain: some View {
        VStack(spacing: 10) {
            Image(systemName: "exclamationmark.triangle")
                .font(.system(size: 28))
                .foregroundColor(.orange)
            Text(title)
                .font(typography.display(size: 13, fallback: .headline))
            Text(message)
                .font(typography.text(size: 12, fallback: .system(size: 12)))
                .foregroundColor(secondaryTextColor)
                .multilineTextAlignment(.center)
                .lineLimit(3)
            Button(buttonTitle, action: retry)
                .padding(.top, 4)
        }
        .padding(20)
        .frame(maxWidth: 280)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(backgroundColor)
        .accessibilityElement(children: .contain)
    }
}

/// Fills a profile column whose account isn't signed in, so it doesn't sit empty; styled like
/// `ColumnLoadErrorView`.
private struct ColumnSignInView: View {
    @Environment(\.deckAccentText) private var deckAccentText
    @Environment(\.deckTypography) private var typography
    let backgroundColor: Color
    let secondaryTextColor: Color
    let signIn: () -> Void
    @Environment(\.deckSkin) private var look

    var body: some View {
        if look.isNone {
            plain
        } else {
            skinned
        }
    }

    /// Like the skin's error card, with the accent instead of the error color.
    private var skinned: some View {
        VStack(spacing: 10) {
            Image(systemName: "person.crop.circle")
                .font(.system(size: 28))
                .foregroundColor(look.hexColor("brandText"))
            Text("Sign in to see this profile")
                .font(typography.display(size: 13, fallback: .headline))
                .foregroundColor(look.fg)
            Text("This account isn't signed in yet.")
                .font(typography.text(size: 12, fallback: .system(size: 12)))
                .foregroundColor(look.hexColor("text"))
                .multilineTextAlignment(.center)
            Button("Sign In", action: signIn)
                .skinButton(.primary)
                .padding(.top, 4)
        }
        .padding(20)
        .modifier(SkinPanel(token: "errorCard", radius: look.cardRadius))
        .frame(maxWidth: 280)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(look.bg)
        .accessibilityElement(children: .contain)
    }

    private var plain: some View {
        VStack(spacing: 10) {
            Image(systemName: "person.crop.circle")
                .font(.system(size: 28))
                .foregroundColor(deckAccentText)
            Text("Sign in to see this profile")
                .font(typography.display(size: 13, fallback: .headline))
            Text("This account isn't signed in yet.")
                .font(typography.text(size: 12, fallback: .system(size: 12)))
                .foregroundColor(secondaryTextColor)
                .multilineTextAlignment(.center)
            Button("Sign In", action: signIn)
                .padding(.top, 4)
        }
        .padding(20)
        .frame(maxWidth: 280)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(backgroundColor)
        .accessibilityElement(children: .contain)
    }
}

/// An icon button for the bottom toolbar, with a hover highlight and its shortcut in the tooltip.
/// The pill on a title bar whose account isn't signed in. Clicking it starts the same sign-in as the
/// profile column's card. Its own gestures win over the title bar's, so it never starts a drag nor
/// scrolls the column to the top.
private struct ColumnSignInChip: View {
    @Environment(\.deckAccentText) private var deckAccentText
    /// The account's name; nil for the default session.
    let accountName: String?
    let signIn: () -> Void

    static func accessibilityLabel(for accountName: String?) -> String {
        "Sign in to \(accountName ?? "𝕏")"
    }

    @Environment(\.deckSkin) private var look
    @Environment(\.deckTypography) private var typography

    var body: some View {
        if look.isNone {
            chip(
                Text("Sign In")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundColor(deckAccentText)
                    .padding(.horizontal, 8)
                    .frame(height: 18)
                    .overlay(Capsule().strokeBorder(deckAccentText, lineWidth: 1))
                    .contentShape(Capsule()))
        } else {
            chip(skinned)
        }
    }

    /// `chip.*`: text, border and fill (Glasshouse's secondary gel).
    private var skinned: some View {
        let radius = look.pillRadius
        let border = look.color("chip.border")
        return Text("Sign In")
            .font(typography.control(size: 11, weight: .semibold, fallback: .system(size: 11, weight: .semibold)))
            .foregroundColor(look.color("chip.fg") ?? look.hexColor("accent2"))
            .padding(.horizontal, 8)
            .frame(height: 18)
            .background(SkinFill(paint: look.paint("chip.fill"), radius: radius))
            .overlay(
                RoundedRectangle(cornerRadius: radius)
                    .strokeBorder(border ?? .clear, lineWidth: border == nil ? 0 : look.number("chip.borderWidth", 1)))
            .contentShape(RoundedRectangle(cornerRadius: radius))
    }

    private func chip<V: View>(_ content: V) -> some View {
        content
            .fixedSize()
            .gesture(
                DragGesture(minimumDistance: 2)
                    .onChanged { _ in }
                    .exclusively(before: TapGesture().onEnded { signIn() })
            )
            .onHover { inside in
                (inside ? NSCursor.pointingHand : NSCursor.openHand).set()
            }
            .help("This account isn't signed in. Click to sign in.")
            .accessibilityElement()
            .accessibilityAddTraits(.isButton)
            .accessibilityLabel(Self.accessibilityLabel(for: accountName))
            .accessibilityAction { signIn() }
    }
}

/// Adds a named accessibility action only while `label` is set (macOS 13 has no conditional
/// `accessibilityActions`).
private struct SignInAccessibilityAction: ViewModifier {
    let label: String?
    let action: () -> Void

    func body(content: Content) -> some View {
        if let label {
            content.accessibilityAction(named: label, action)
        } else {
            content
        }
    }
}

/// Names a column: prefilled with its current name, empty for the default one.
private struct RenameColumnSheet: View {
    let onRename: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var text: String
    @FocusState private var isFieldFocused: Bool
    @Environment(\.deckTypography) private var typography

    init(title: String, onRename: @escaping (String) -> Void) {
        self.onRename = onRename
        _text = State(initialValue: title)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            SkinHeading("Rename Column", size: 13, fallback: .headline)
            TextField("Name", text: $text)
                .textFieldStyle(.roundedBorder)
                .labelsHidden()
                .focused($isFieldFocused)
                .onSubmit(rename)
            Text("Leave it empty to use the default name.")
                .font(typography.text(size: 10, fallback: .caption))
                .foregroundColor(.secondary)
            HStack {
                Spacer()
                Button("Cancel") { dismiss() }
                    .keyboardShortcut(.cancelAction)
                    .skinButton(.secondary)
                Button("Rename", action: rename)
                    .keyboardShortcut(.defaultAction)
                    .skinButton(.primary)
            }
        }
        .padding(20)
        .frame(width: 320)
        .onAppear {
            isFieldFocused = true
            // Select the whole name, so typing replaces it.
            DispatchQueue.main.async {
                (NSApp.keyWindow?.firstResponder as? NSText)?.selectAll(nil)
            }
        }
    }

    private func rename() {
        onRename(text)
        dismiss()
    }
}

/// A column as the ⌘K sheet lists it, and what its text field can find it by.
struct QuickOpenColumn: Equatable {
    let id: UUID
    let title: String
    let systemImage: String
    /// "@name" of the column's signed-in account, if known.
    let handle: String?
    /// The account's name from settings.json; nil for the default session.
    let accountName: String?
    /// The account's dot color (hex), only while the deck uses two or more accounts.
    let accountColor: String?
    /// "⌘1"…"⌘9" for the first nine columns.
    let shortcut: String?
}

/// What the ⌘K sheet lists for the text typed so far (kept apart from the view, so it can be tested).
enum QuickOpen {
    enum Row: Equatable {
        case column(QuickOpenColumn)
        case search(String)
    }

    /// The columns whose title, handle or account name contains the text (all of them, in order,
    /// while it's blank), then searching 𝕏 for it unless it's blank.
    static func rows(for text: String, columns: [QuickOpenColumn]) -> [Row] {
        let query = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty else { return columns.map(Row.column) }
        let found = columns.filter { Self.matches($0, query) }
        return found.map(Row.column) + [.search(query)]
    }

    static func matches(_ column: QuickOpenColumn, _ query: String) -> Bool {
        [column.title, column.handle, column.accountName].contains { field in
            field?.range(of: query, options: .caseInsensitive) != nil
        }
    }

    static func accessibilityLabel(for row: Row) -> String {
        switch row {
        case .column(let column): return "Go to \(column.title)"
        case .search(let query): return "Search 𝕏 for “\(query)”"
        }
    }
}

/// ⌘K: goes to a column by name, or adds a search column for the text, with the account to search
/// as when the deck uses several.
private struct QuickOpenSheet: View {
    /// The account names to choose from (the Columns window's, besides Default) and the one to
    /// start with: the active column's, nil for the default session.
    struct Accounts {
        var names: [String]
        var selected: String?
    }

    let columns: [QuickOpenColumn]
    let accounts: Accounts?
    let onGoTo: (_ columnID: UUID) -> Void
    let onSearch: (_ query: String, _ account: String?) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.deckTypography) private var typography
    @State private var query = ""
    @State private var accountChoice: String
    @State private var selection = 0
    /// Return can reach both the key monitor and the field's onSubmit; only one thing happens.
    @State private var hasActed = false
    @State private var keyMonitor: Any?
    @FocusState private var isFieldFocused: Bool

    private static let defaultAccountTag = "\u{0}default"
    private static let rowHeight: CGFloat = 28
    private static let maxVisibleRows = 8

    init(
        columns: [QuickOpenColumn], accounts: Accounts?, onGoTo: @escaping (_ columnID: UUID) -> Void,
        onSearch: @escaping (_ query: String, _ account: String?) -> Void
    ) {
        self.columns = columns
        self.accounts = accounts
        self.onGoTo = onGoTo
        self.onSearch = onSearch
        _accountChoice = State(initialValue: accounts?.selected ?? Self.defaultAccountTag)
    }

    private var rows: [QuickOpen.Row] { QuickOpen.rows(for: query, columns: columns) }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            SkinHeading("Go to Column or Search", size: 13, fallback: .headline)
            TextField("Go to Column or Search", text: $query,
                      prompt: Text("Column name, or a search like from:NASA…"))
                .textFieldStyle(.roundedBorder)
                .labelsHidden()
                .focused($isFieldFocused)
                .onSubmit { act(on: selection) }
                .onChange(of: query) { _ in selection = 0 }
            rowList(rows)
            if let accounts {
                accountPicker(accounts)
            }
            HStack {
                Spacer()
                Button("Cancel") { dismiss() }
                    .keyboardShortcut(.cancelAction)
                    .skinButton(.secondary)
            }
        }
        .padding(20)
        .frame(width: 380)
        .onAppear {
            isFieldFocused = true
            installKeyMonitor()
        }
        .onDisappear(perform: removeKeyMonitor)
    }

    private func rowList(_ rows: [QuickOpen.Row]) -> some View {
        ScrollViewReader { proxy in
            ScrollView(.vertical) {
                VStack(spacing: 0) {
                    ForEach(Array(rows.enumerated()), id: \.offset) { index, row in
                        rowButton(row, index: index)
                            .id(index)
                    }
                }
            }
            .frame(height: Self.rowHeight * CGFloat(min(rows.count, Self.maxVisibleRows)))
            .onChange(of: selection) { proxy.scrollTo($0) }
        }
    }

    private func rowButton(_ row: QuickOpen.Row, index: Int) -> some View {
        let isSelected = index == selection
        return Button {
            act(on: index)
        } label: {
            QuickOpenRowView(row: row, isSelected: isSelected)
                .frame(height: Self.rowHeight)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(QuickOpen.accessibilityLabel(for: row))
        .accessibilityAddTraits(isSelected ? .isSelected : [])
    }

    private func accountPicker(_ accounts: Accounts) -> some View {
        Picker("Search with", selection: $accountChoice) {
            Text("Default").tag(Self.defaultAccountTag)
            ForEach(accounts.names, id: \.self) { name in
                Text(name).tag(name)
            }
        }
    }

    /// ↑/↓ move the selection (wrapping) and Return acts on it, while the field keeps the keyboard.
    private func installKeyMonitor() {
        guard keyMonitor == nil else { return }
        keyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { event in
            handleKey(event) ? nil : event
        }
    }

    private func removeKeyMonitor() {
        if let keyMonitor { NSEvent.removeMonitor(keyMonitor) }
        keyMonitor = nil
    }

    private func handleKey(_ event: NSEvent) -> Bool {
        guard event.modifierFlags.intersection([.command, .control, .option, .shift]).isEmpty else {
            return false
        }
        switch event.keyCode {
        case 125: moveSelection(by: 1)
        case 126: moveSelection(by: -1)
        case 36, 76: act(on: selection)
        default: return false
        }
        return true
    }

    private func moveSelection(by delta: Int) {
        let count = rows.count
        guard count > 0 else { return }
        selection = ((selection + delta) % count + count) % count
    }

    private func act(on index: Int) {
        let rows = rows
        guard !hasActed, rows.indices.contains(index) else { return }
        hasActed = true
        removeKeyMonitor()
        switch rows[index] {
        case .column(let column):
            onGoTo(column.id)
        case .search(let query):
            onSearch(query, accountChoice == Self.defaultAccountTag ? nil : accountChoice)
        }
        dismiss()
    }
}

/// One row of the ⌘K sheet: a column (icon, title, account dot, shortcut) or the search.
private struct QuickOpenRowView: View {
    @Environment(\.deckAccent) private var deckAccent
    @Environment(\.deckSkin) private var look
    let row: QuickOpen.Row
    let isSelected: Bool

    var body: some View {
        HStack(spacing: 8) {
            content
        }
        .font(.system(size: 13))
        .padding(.horizontal, 8)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: look.isNone ? 5 : min(look.controlRadius, 14))
                .fill(isSelected ? deckAccent.opacity(0.2) : Color.clear))
        .contentShape(Rectangle())
    }

    @ViewBuilder
    private var content: some View {
        switch row {
        case .column(let column):
            columnContent(column)
        case .search(let query):
            Image(systemName: "magnifyingglass")
                .frame(width: 18)
                .foregroundColor(.secondary)
            Text("Search 𝕏 for “\(query)”")
                .lineLimit(1)
                .truncationMode(.middle)
            Spacer(minLength: 0)
        }
    }

    @ViewBuilder
    private func columnContent(_ column: QuickOpenColumn) -> some View {
        Image(systemName: column.systemImage)
            .frame(width: 18)
            .foregroundColor(.secondary)
        Text(column.title)
            .lineLimit(1)
            .truncationMode(.middle)
        if let color = column.accountColor {
            SkinAccountDot(color: Color(hex: color))
        }
        Spacer(minLength: 0)
        if let shortcut = column.shortcut {
            Text(shortcut)
                .monospacedDigit()
                .foregroundColor(.secondary)
        }
    }
}

private struct ToolbarIconButton: View {
    let systemImage: String
    let help: String
    let action: () -> Void
    @State private var isHovering = false
    @Environment(\.isEnabled) private var isEnabled
    @Environment(\.deckSkin) private var look

    var body: some View {
        Button(action: action) {
            if look.isNone {
                Image(systemName: systemImage)
                    .font(.system(size: 13, weight: .medium))
                    .frame(width: 28, height: 28)
                    .background(
                        RoundedRectangle(cornerRadius: 6)
                            .fill(Color.primary.opacity(isHovering && isEnabled ? 0.1 : 0)))
                    .contentShape(Rectangle())
            } else {
                skinned
            }
        }
        .buttonStyle(.plain)
        .opacity(isEnabled ? 1 : 0.4)
        .onHover { isHovering = $0 }
        .help(help)
        .accessibilityLabel(help)
    }

    /// `toolbar.button.*`: a rounded square (radius.control) or Glasshouse's orb, and its hover paint.
    private var skinned: some View {
        let isHovered = isHovering && isEnabled
        let isOrb = look.string("toolbar.button.shape") == "orb"
        let radius = isOrb ? 14 : min(look.controlRadius, 14)
        let outline = look.token("toolbar.button.hoverOutline")
        return Image(systemName: systemImage)
            .font(.system(size: 13, weight: .medium))
            .foregroundColor(isHovered ? look.color("toolbar.button.hoverFg") : nil)
            .frame(width: 28, height: 28)
            .background(
                ZStack {
                    if isOrb && !isHovered {
                        Circle().fill(look.glassColor("orb.idle") ?? .clear)
                        Circle().fill(RadialGradient(
                            colors: [.white.opacity(0.85), .white.opacity(0)], center: .top, startRadius: 0, endRadius: 12))
                    }
                    if isHovered {
                        SkinFill(paint: look.paint("toolbar.button.hoverFill"), radius: radius)
                    }
                })
            .overlay(
                RoundedRectangle(cornerRadius: radius)
                    .strokeBorder(
                        isHovered ? (look.color(value: outline["color"]) ?? .clear) : .clear,
                        lineWidth: CGFloat(outline["width"].number ?? 0)))
            .skinShadows(isHovered ? look.shadows("toolbar.button.hoverShadow") : [], radius: radius)
            .contentShape(Rectangle())
            .animation(
                look.reduceMotion ? nil : .easeOut(duration: look.number("motion.hoverMs", 120) / 1000), value: isHovered)
    }
}

//struct ContentView_Previews: PreviewProvider {
//    private static var defaultConfig: AppConfig {
//        return AppConfig(columns: [
//            AppConfig.Column(type: .forYou),
//            AppConfig.Column(type: .following),
//            AppConfig.Column(type: .notifications),
//            AppConfig.Column(type: .profile),
//        ])
//    }
//
//    static var previews: some View {
//        ContentView(appConfig: defaultConfig)
//            .frame(minWidth: 1280, minHeight: 900)
//    }
//}
