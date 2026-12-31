import SwiftUI
import WebKit
import AppKit

/// What the menu's Reply Later carries.
private struct ReplyLaterChoice {
    let url: URL
    let text: String
}

/// A web view that says when it gets the keyboard, so the deck knows which column is active, and
/// lets the menu bar see shortcuts before the page does. Sideways scrolling goes on to the row of
/// columns when the page has nowhere left to scroll that way (from XDeck, by morishin).
final class DeckWebView: WKWebView {
    var onBecomeFirstResponder: (() -> Void)?
    /// The 𝕏 link under the last right click (the page reports it before WebKit builds its menu).
    var contextLinkURL: URL?
    /// The post under it, wherever in the post the click was, and what it says.
    var contextPost: (url: URL, text: String)?
    /// The other columns a link can be opened in, for the "Open Link in Column" submenu.
    var linkTargets: [LinkTarget] = []
    /// Opens a link in a column (nil: a new one, right after this column).
    var onOpenLink: ((URL, UUID?) -> Void)?
    /// Puts a post in the Reply Later list.
    var onAddReply: ((URL, String) -> Void)?

    /// Links to 𝕏 pages get "Open Link in New Column" and "Open Link in Column ▸" at the top of
    /// WebKit's menu. "Open Link in New Window" goes: the deck has no windows to open it in.
    override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) {
        super.willOpenMenu(menu, with: event)
        menu.items.removeAll { $0.identifier?.rawValue == "WKMenuItemIdentifierOpenLinkInNewWindow" }
        addReplyLater(to: menu)
        guard let url = contextLinkURL, onOpenLink != nil,
              menu.items.contains(where: { $0.identifier?.rawValue == "WKMenuItemIdentifierCopyLink" })
        else { return }

        var items: [NSMenuItem] = []
        let newColumn = NSMenuItem(
            title: "Open Link in New Column", action: #selector(openLinkFromMenu(_:)), keyEquivalent: "")
        newColumn.target = self
        newColumn.representedObject = LinkMenuChoice(url: url, columnID: nil)
        items.append(newColumn)
        if !linkTargets.isEmpty {
            let submenu = NSMenu()
            for target in linkTargets {
                let item = NSMenuItem(title: target.title, action: #selector(openLinkFromMenu(_:)), keyEquivalent: "")
                item.target = self
                item.representedObject = LinkMenuChoice(url: url, columnID: target.id)
                submenu.addItem(item)
            }
            let column = NSMenuItem(title: "Open Link in Column", action: nil, keyEquivalent: "")
            column.submenu = submenu
            items.append(column)
        }
        let browser = NSMenuItem(
            title: "Open Link in Browser", action: #selector(openLinkInBrowser(_:)), keyEquivalent: "")
        browser.target = self
        browser.representedObject = url
        items.append(browser)
        items.append(.separator())
        for (index, item) in items.enumerated() {
            menu.insertItem(item, at: index)
        }
    }

    /// Reply Later, for a link to a post or anywhere on a post. Under the link's own items, if any.
    private func addReplyLater(to menu: NSMenu) {
        guard onAddReply != nil else { return }
        let link = contextLinkURL.flatMap { ReplyText.parsePostURL($0.absoluteString) == nil ? nil : $0 }
        guard let url = contextPost?.url ?? link else { return }
        let item = NSMenuItem(title: "Reply Later", action: #selector(addReplyFromMenu(_:)), keyEquivalent: "")
        item.target = self
        item.representedObject = ReplyLaterChoice(url: url, text: contextPost?.text ?? "")
        if !menu.items.isEmpty { menu.insertItem(.separator(), at: 0) }
        menu.insertItem(item, at: 0)
    }

    override func didCloseMenu(_ menu: NSMenu, with event: NSEvent?) {
        super.didCloseMenu(menu, with: event)
        contextLinkURL = nil
        contextPost = nil
    }

    @objc private func openLinkFromMenu(_ sender: NSMenuItem) {
        guard let choice = sender.representedObject as? LinkMenuChoice else { return }
        onOpenLink?(choice.url, choice.columnID)
    }

    @objc private func addReplyFromMenu(_ sender: NSMenuItem) {
        guard let choice = sender.representedObject as? ReplyLaterChoice else { return }
        onAddReply?(choice.url, choice.text)
    }

    @objc private func openLinkInBrowser(_ sender: NSMenuItem) {
        guard let url = sender.representedObject as? URL else { return }
        NSWorkspace.shared.open(url)
    }

    override func becomeFirstResponder() -> Bool {
        let didBecome = super.becomeFirstResponder()
        if didBecome { onBecomeFirstResponder?() }
        return didBecome
    }

    /// WebKit sends key equivalents to the page first and only gives the menu bar the ones the page
    /// leaves alone, later. The deck's own shortcuts (⌘[, ⇧⌘R, ⌥⌘←…) go to the menu bar first, so
    /// a page can't swallow them; anything the menu bar doesn't use still reaches the page.
    override func performKeyEquivalent(with event: NSEvent) -> Bool {
        if window?.firstResponder === self,
           !event.modifierFlags.intersection([.command, .control]).isEmpty,
           NSApp.mainMenu?.performKeyEquivalent(with: event) == true {
            return true
        }
        return super.performKeyEquivalent(with: event)
    }

    /// ⌃Tab can arrive as a plain key press, which the page or the window's key-view loop would take.
    override func keyDown(with event: NSEvent) {
        if event.keyCode == 48, event.modifierFlags.contains(.control),
           NSApp.mainMenu?.performKeyEquivalent(with: event) == true {
            return
        }
        super.keyDown(with: event)
    }

    // MARK: Sideways scrolling

    private enum Target {
        case page, columns
    }

    // Whether something under the pointer can still scroll, as reported by the page.
    var pageCanScrollLeft = false
    var pageCanScrollRight = false

    // When a mouse wheel last scrolled the columns, shared because they move under the pointer.
    private static var lastColumnsWheelTime: TimeInterval = 0
    private static let wheelRunInterval: TimeInterval = 0.3

    private var gestureTarget: Target?
    // Events at the start of a gesture that don't say which way it goes yet.
    private var undecidedEvents: [NSEvent] = []

    override func scrollWheel(with event: NSEvent) {
        // A mouse wheel has no gestures. A run of horizontal events that started scrolling the columns
        // keeps doing so, even as another column arrives under the pointer.
        if event.phase.isEmpty && event.momentumPhase.isEmpty {
            let continuesRun = isHorizontal(event)
                && event.timestamp - Self.lastColumnsWheelTime < Self.wheelRunInterval
            let target = continuesRun ? .columns : target(for: event)
            if target == .columns {
                Self.lastColumnsWheelTime = event.timestamp
            }
            send(event, to: target)
            return
        }
        if event.phase.contains(.mayBegin) || event.phase.contains(.began) {
            if event.phase.contains(.mayBegin) { undecidedEvents = [] }
            gestureTarget = nil
        }
        // A gesture, including its momentum, stays with the target chosen when it started moving.
        if let gestureTarget {
            send(event, to: gestureTarget)
            return
        }
        let isMoving = event.scrollingDeltaX != 0 || event.scrollingDeltaY != 0
        let isOver = event.phase.contains(.ended) || event.phase.contains(.cancelled)
        undecidedEvents.append(event)
        guard isMoving || isOver else { return }
        let target = isMoving ? target(for: event) : .page
        gestureTarget = isOver ? nil : target
        undecidedEvents.forEach { send($0, to: target) }
        undecidedEvents = []
    }

    private func target(for event: NSEvent) -> Target {
        guard isHorizontal(event), canScrollColumns else { return .page }
        // A positive delta reveals what's on the left.
        return (event.scrollingDeltaX > 0 ? pageCanScrollLeft : pageCanScrollRight) ? .page : .columns
    }

    private func isHorizontal(_ event: NSEvent) -> Bool {
        abs(event.scrollingDeltaX) > abs(event.scrollingDeltaY)
    }

    private var canScrollColumns: Bool {
        guard let scrollView = enclosingScrollView, let content = scrollView.documentView else { return false }
        return content.frame.width > scrollView.contentView.bounds.width + 1
    }

    private func send(_ event: NSEvent, to target: Target) {
        if target == .columns, let scrollView = enclosingScrollView {
            scrollView.scrollWheel(with: event)
        } else {
            super.scrollWheel(with: event)
        }
    }
}

/// A column a link can be opened in, as the "Open Link in Column" submenu lists it.
struct LinkTarget: Equatable {
    let id: UUID
    let title: String
}

private final class LinkMenuChoice: NSObject {
    let url: URL
    let columnID: UUID?
    init(url: URL, columnID: UUID?) {
        self.url = url
        self.columnID = columnID
    }
}

struct WebView: NSViewRepresentable {
    typealias NSViewType = DeckWebView

    /// Pretend Safari because 𝕏 bans the user agent of WebView
    static let safariUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Safari/605.1.15"

    /// Whether the page is loading, for a single web view (the login screen). Columns use
    /// `onLoadingChange` instead, so each one has its own state.
    var isLoading: Binding<Bool>? = nil
    @Binding var url: URL
    @Binding var alertMessage: String?
    @Binding var messageFromWebView: String?
    var scriptExecutionRequest: String? = nil

    @AppStorage("pageZoom") var pageZoom: Double = 1

    var scriptExecutionToken: Int = 0
    var refreshSwitch: Bool = false
    /// Builds the web view's configuration. Called once, when the web view is created, rather than
    /// on every SwiftUI update: the configuration is only read at creation.
    var makeConfiguration: (() -> WKWebViewConfiguration)? = nil
    /// Whether 𝕏's side navigation is hidden. It can change while the page is open (columns were
    /// moved), and is then applied in place instead of rebuilding and reloading the web view.
    var isCompact: Bool? = nil
    /// Picks 𝕏's theme and accent on the page (`WebViewConfigurations.setThemeScript`). When it
    /// changes, it's applied in place too, like `isCompact`.
    var themeScript: String? = nil
    /// Picks the font of 𝕏's pages (`WebViewConfigurations.setPostFontScript`), applied in place too.
    var postFontScript: String? = nil
    /// Picks the skin's treatment of the page (`WebViewConfigurations.setSkinScript`), applied in
    /// place too.
    var skinScript: String? = nil
    /// The loading skeleton's call (`WebViewConfigurations.showSkeletonScript`). It only runs at
    /// document start, so when it changes (𝕏's mode, the theme, the column's place) only the
    /// user scripts are swapped, for the next load.
    var skeletonScript: String? = nil
    /// The page's background, shown until the page paints instead of WebKit's white. Nil: WebKit's.
    var pageBackground: NSColor? = nil
    /// Whether the page always paints its own background (𝕏 does), so the web view can stay
    /// transparent. Other pages get WebKit's white back once they've loaded.
    var pageDrawsOwnBackground: Bool = false
    /// Reports video downloads to the page's download buttons; runs again whenever the token changes.
    var downloadStatesScript: String? = nil
    var downloadStatesToken: Int = 0
    /// Reports whether the page can go back, each time that changes.
    var onCanGoBackChange: ((Bool) -> Void)? = nil
    /// Reports whether the main frame is loading (𝕏's in-page navigations don't count).
    var onLoadingChange: ((Bool) -> Void)? = nil
    /// Reports why the main frame failed to load, or nil once a load succeeds.
    var onLoadError: ((String?) -> Void)? = nil
    /// Reports that the page's process died (it crashed, or macOS closed it to free memory) and
    /// the column is blank until its page loads again.
    var onProcessTerminate: (() -> Void)? = nil
    /// Goes back a page, or reopens the column's own page, whenever its token changes.
    var navigationRequest: ColumnNavigation? = nil
    /// Reports that the page got the keyboard (the user clicked into it, or ⌘1…⌘9 focused it).
    var onFocus: (() -> Void)? = nil
    /// Reports the page's title each time it changes (𝕏 starts it with the unread count).
    var onTitleChange: ((String?) -> Void)? = nil
    /// Reports what a `checkIdle` request found: true when the page is scrolled to the top and
    /// nothing in it is being typed into, so an auto refresh won't take anything away.
    var onIdleCheck: ((Bool) -> Void)? = nil
    /// The other columns, for "Open Link in Column" in the page's context menu.
    var linkTargets: [LinkTarget] = []
    /// Opens a right-clicked 𝕏 link in a column (nil: a new one). Without it the menu stays WebKit's.
    var onOpenLink: ((URL, UUID?) -> Void)? = nil
    /// Puts a right-clicked post's link in the Replies tray (only its address).
    var onAddReply: ((URL, String) -> Void)? = nil

    func makeNSView(context: Context) -> DeckWebView {
        let configuration = makeConfiguration?() ?? WKWebViewConfiguration()
        configuration.userContentController.add(context.coordinator, name: WebViewConfigurations.handlerName)
        configuration.userContentController.add(
            context.coordinator, name: WebViewConfigurations.contextLinkHandlerName)
        configuration.userContentController.add(
            context.coordinator, name: WebViewConfigurations.horizontalScrollHandlerName)
        let webView = DeckWebView(frame: .zero, configuration: configuration)
        webView.customUserAgent = Self.safariUserAgent
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        // 𝕏 changes pages without loading new ones, but the address changes each time.
        context.coordinator.urlObservation = webView.observe(\.url) { [weak coordinator = context.coordinator] webView, _ in
            coordinator?.reportCanGoBack(webView)
        }
        // isLoading follows the main frame only, through redirects and cancellations, which the
        // delegate callbacks alone make hard to track.
        context.coordinator.loadingObservation = webView.observe(\.isLoading, options: [.initial, .new]) {
            [weak coordinator = context.coordinator] webView, _ in
            coordinator?.reportLoading(webView.isLoading)
        }
        context.coordinator.titleObservation = webView.observe(\.title, options: [.initial, .new]) {
            [weak coordinator = context.coordinator] webView, _ in
            coordinator?.reportTitle(webView.title)
        }
        webView.onBecomeFirstResponder = { [weak coordinator = context.coordinator] in
            coordinator?.reportFocus()
        }
        if let pageBackground {
            webView.underPageBackgroundColor = pageBackground
            context.coordinator.lastPageBackground = pageBackground
        }
        context.coordinator.load(url, in: webView)
        return webView
    }

    func updateNSView(_ webView: DeckWebView, context: Context) {
        webView.linkTargets = linkTargets
        webView.onOpenLink = onOpenLink
        webView.onAddReply = onAddReply
        // First, so a reload in this same update already gets the new theme's scripts.
        if themeScript != context.coordinator.lastThemeScript, let themeScript {
            context.coordinator.lastThemeScript = themeScript
            webView.evaluateJavaScript(themeScript)
            replaceUserScripts(of: webView)
        }
        if skinScript != context.coordinator.lastSkinScript, let skinScript {
            context.coordinator.lastSkinScript = skinScript
            webView.evaluateJavaScript(skinScript)
            replaceUserScripts(of: webView)
        }
        if postFontScript != context.coordinator.lastPostFontScript, let postFontScript {
            context.coordinator.lastPostFontScript = postFontScript
            webView.evaluateJavaScript(postFontScript)
            replaceUserScripts(of: webView)
        }
        if skeletonScript != context.coordinator.lastSkeletonScript, let skeletonScript {
            context.coordinator.lastSkeletonScript = skeletonScript
            replaceUserScripts(of: webView)
        }
        if pageBackground != context.coordinator.lastPageBackground, let pageBackground {
            context.coordinator.lastPageBackground = pageBackground
            webView.underPageBackgroundColor = pageBackground
        }
        if url != context.coordinator.lastUrl {
            context.coordinator.lastUrl = url
            context.coordinator.load(url, in: webView)
        }
        if refreshSwitch != context.coordinator.refreshSwitch {
            context.coordinator.load(url, in: webView)
            context.coordinator.refreshSwitch = refreshSwitch
        } else if let script = scriptExecutionRequest, scriptExecutionToken != context.coordinator.lastHandledScriptToken {
            webView.evaluateJavaScript(script)
            context.coordinator.lastHandledScriptToken = scriptExecutionToken
        }
        if isCompact != context.coordinator.lastIsCompact, let isCompact {
            context.coordinator.lastIsCompact = isCompact
            webView.evaluateJavaScript(WebViewConfigurations.setCompactScript(isCompact))
            replaceUserScripts(of: webView)
        }
        if downloadStatesToken != context.coordinator.lastDownloadStatesToken, let downloadStatesScript {
            context.coordinator.lastDownloadStatesToken = downloadStatesToken
            webView.evaluateJavaScript(downloadStatesScript)
        }
        if let navigationRequest, navigationRequest.token != context.coordinator.lastNavigationToken {
            context.coordinator.lastNavigationToken = navigationRequest.token
            switch navigationRequest.action {
            case .back:
                if context.coordinator.canGoBack(webView) { webView.goBack() }
            case .start:
                context.coordinator.load(url, in: webView)
            case .open(let link):
                // Not the column's own page: Back returns from it.
                context.coordinator.prepareBackground(of: webView)
                webView.load(URLRequest(url: link))
            case .focus:
                webView.window?.makeFirstResponder(webView)
            case .scrollToTop(let smooth):
                webView.evaluateJavaScript(
                    "window.scrollTo({ top: 0, behavior: '\(smooth ? "smooth" : "auto")' });")
            case .checkIdle:
                context.coordinator.checkIdle(webView)
            }
        }
        if webView.pageZoom != pageZoom {
            webView.pageZoom = CGFloat(pageZoom)
        }
    }

    /// Future loads (a refresh, a navigation) get the scripts for the column's current role and theme.
    private func replaceUserScripts(of webView: WKWebView) {
        guard let scripts = makeConfiguration?().userContentController.userScripts else { return }
        let controller = webView.configuration.userContentController
        controller.removeAllUserScripts()
        scripts.forEach(controller.addUserScript)
    }

    /// The content controller holds its message handler strongly, so a removed column's web view
    /// and coordinator would never be freed without this.
    static func dismantleNSView(_ webView: DeckWebView, coordinator: Coordinator) {
        webView.onBecomeFirstResponder = nil
        webView.onOpenLink = nil
        webView.onAddReply = nil
        webView.configuration.userContentController.removeScriptMessageHandler(
            forName: WebViewConfigurations.handlerName)
        webView.configuration.userContentController.removeScriptMessageHandler(
            forName: WebViewConfigurations.contextLinkHandlerName)
        webView.configuration.userContentController.removeScriptMessageHandler(
            forName: WebViewConfigurations.horizontalScrollHandlerName)
        webView.stopLoading()
    }

    func makeCoordinator() -> Coordinator {
        return Coordinator(owner: self)
    }
}

/// Something done to a column's page from outside it: its Back button, "Back to …" or Reload
/// Column (`start`), "Open Link in Column" (`open`), ⌘1…⌘9 (`focus`), a click on its title bar
/// (`scrollToTop`), or asking the page whether an auto refresh can go ahead (`checkIdle`).
struct ColumnNavigation: Equatable {
    enum Action: Equatable { case back, start, open(URL), focus, scrollToTop(smooth: Bool), checkIdle }
    let action: Action
    let token: Int
}

class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    private let owner: WebView
    var lastUrl: URL
    var refreshSwitch: Bool
    var lastHandledScriptToken: Int
    var lastIsCompact: Bool?
    var lastThemeScript: String?
    var lastPostFontScript: String?
    var lastSkinScript: String?
    var lastSkeletonScript: String?
    var lastPageBackground: NSColor?
    var lastDownloadStatesToken: Int = 0
    var lastNavigationToken: Int
    var urlObservation: NSKeyValueObservation?
    var loadingObservation: NSKeyValueObservation?
    var titleObservation: NSKeyValueObservation?
    /// How many pages were behind the column's own page when the app last opened it (a refresh
    /// adds one). Back only goes through the pages the column was taken to after that.
    private var startBackCount = 0
    private var startNavigation: WKNavigation?
    private var lastReportedCanGoBack: Bool?
    private var lastReportedLoading: Bool?
    private var lastReportedError: String??
    private var lastReportedTitle: String??

    init(owner: WebView) {
        self.owner = owner
        self.lastUrl = owner.url
        // Start from the current value, so a column added after a refresh doesn't reload right away.
        self.refreshSwitch = owner.refreshSwitch
        self.lastHandledScriptToken = owner.scriptExecutionToken
        self.lastIsCompact = owner.isCompact
        self.lastThemeScript = owner.themeScript
        self.lastPostFontScript = owner.postFontScript
        self.lastSkinScript = owner.skinScript
        self.lastSkeletonScript = owner.skeletonScript
        self.lastNavigationToken = owner.navigationRequest?.token ?? 0
        super.init()
    }

    func load(_ url: URL, in webView: WKWebView) {
        prepareBackground(of: webView)
        startNavigation = webView.load(URLRequest(url: url))
    }

    /// Before a load the app starts: no white background of WebKit's own until the page paints, so
    /// what shows is the page's color behind the web view and then the skeleton.
    func prepareBackground(of webView: WKWebView) {
        guard owner.pageBackground != nil else { return }
        Self.setDrawsBackground(false, of: webView)
    }

    /// A page that doesn't paint its own background gets WebKit's white back once it's loaded.
    private func restoreBackground(of webView: WKWebView) {
        guard owner.pageBackground != nil, !owner.pageDrawsOwnBackground else { return }
        Self.setDrawsBackground(true, of: webView)
    }

    /// WKWebView's drawsBackground (AppKit only, not public API; key-value coding reaches its
    /// `_setDrawsBackground:`): checked first, so a WebKit without it just keeps its background.
    private static func setDrawsBackground(_ draws: Bool, of webView: WKWebView) {
        let hasSetter = ["setDrawsBackground:", "_setDrawsBackground:"]
            .contains { webView.responds(to: NSSelectorFromString($0)) }
        guard hasSetter, (webView.value(forKey: "drawsBackground") as? Bool) != draws else { return }
        webView.setValue(draws, forKey: "drawsBackground")
    }

    func canGoBack(_ webView: WKWebView) -> Bool {
        webView.backForwardList.backList.count > startBackCount
    }

    func reportCanGoBack(_ webView: WKWebView) {
        guard let report = owner.onCanGoBackChange else { return }
        let canGoBack = canGoBack(webView)
        guard canGoBack != lastReportedCanGoBack else { return }
        lastReportedCanGoBack = canGoBack
        DispatchQueue.main.async { report(canGoBack) }
    }

    func reportLoading(_ isLoading: Bool) {
        guard isLoading != lastReportedLoading else { return }
        lastReportedLoading = isLoading
        // Async: KVO can fire while SwiftUI is updating the view (a refresh starts a load there).
        DispatchQueue.main.async { [owner] in
            if let binding = owner.isLoading, binding.wrappedValue != isLoading {
                binding.wrappedValue = isLoading
            }
            owner.onLoadingChange?(isLoading)
        }
    }

    func reportTitle(_ title: String?) {
        guard let report = owner.onTitleChange, lastReportedTitle != .some(title) else { return }
        lastReportedTitle = .some(title)
        // Async: KVO can fire while SwiftUI is updating the view.
        DispatchQueue.main.async { report(title) }
    }

    /// Scrolled to the top (less than 5 points down) and no text field, text area or editable
    /// element (𝕏's post box) has the keyboard.
    private static let idleCheckScript = """
        (() => {
            const el = document.activeElement;
            const editing = !!el && (el.matches('input, textarea, [contenteditable]') || el.isContentEditable);
            return window.scrollY < 5 && !editing;
        })();
        """

    func checkIdle(_ webView: WKWebView) {
        guard let report = owner.onIdleCheck else { return }
        webView.evaluateJavaScript(Self.idleCheckScript) { result, _ in
            let isIdle = (result as? Bool) ?? false
            DispatchQueue.main.async { report(isIdle) }
        }
    }

    func reportFocus() {
        guard let report = owner.onFocus else { return }
        // Async: focus can move while SwiftUI is updating the view (⌘1…⌘9 focuses from there).
        DispatchQueue.main.async { report() }
    }

    private func reportError(_ message: String?) {
        guard let report = owner.onLoadError, lastReportedError != .some(message) else { return }
        lastReportedError = .some(message)
        DispatchQueue.main.async { report(message) }
    }

    /// Whether a failed navigation really failed. A cancelled one (a new load replaced it, or a
    /// policy decision stopped it) isn't an error worth showing.
    static func isLoadFailure(_ error: Error) -> Bool {
        let error = error as NSError
        if error.domain == NSURLErrorDomain && error.code == NSURLErrorCancelled { return false }
        // WebKitErrorFrameLoadInterruptedByPolicyChange
        if error.domain == "WebKitErrorDomain" && error.code == 102 { return false }
        return true
    }

    /// The link if it's to an 𝕏 page (over https, on x.com or twitter.com); other links (t.co,
    /// outside sites) only get WebKit's own menu items.
    static func xLink(_ url: URL) -> URL? {
        guard url.scheme == "https", let host = url.host()?.lowercased() else { return nil }
        let hosts = ["x.com", "twitter.com", "www.x.com", "www.twitter.com", "mobile.x.com", "mobile.twitter.com"]
        return hosts.contains(host) ? url : nil
    }

    // MARK: WKNavigationDelegate
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        if navigation == startNavigation {
            startBackCount = webView.backForwardList.backList.count
        }
        reportCanGoBack(webView)
        // The new page is on screen, so an earlier failure no longer applies.
        reportError(nil)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        reportCanGoBack(webView)
        reportError(nil)
        restoreBackground(of: webView)
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        restoreBackground(of: webView)
        guard Self.isLoadFailure(error) else { return }
        reportError(error.localizedDescription)
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        restoreBackground(of: webView)
        guard Self.isLoadFailure(error) else { return }
        reportError(error.localizedDescription)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard let report = owner.onProcessTerminate else { return }
        // The next load is a new page, so a failure it has must be reported even if it repeats one.
        lastReportedError = nil
        DispatchQueue.main.async { report() }
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if case .linkActivated = navigationAction.navigationType, let url = navigationAction.request.url {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    // MARK: WKUIDelegate
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
        owner.alertMessage = message
        print("🚨️ \(message)")
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let openPanel = NSOpenPanel()
        openPanel.canChooseFiles = true
        openPanel.canChooseDirectories = false
        openPanel.allowsMultipleSelection = parameters.allowsMultipleSelection
        openPanel.begin { response in
            if response == .OK {
                completionHandler(openPanel.urls)
            } else {
                completionHandler(nil)
            }
        }
    }

    // MARK: WKScriptMessageHandler
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == WebViewConfigurations.horizontalScrollHandlerName {
            if let webView = message.webView as? DeckWebView, let state = message.body as? [String: Bool] {
                webView.pageCanScrollLeft = state["left"] ?? false
                webView.pageCanScrollRight = state["right"] ?? false
            }
            return
        }
        if message.name == WebViewConfigurations.contextLinkHandlerName {
            guard let webView = message.webView as? DeckWebView, let body = message.body as? [String: String] else { return }
            webView.contextLinkURL = body["link"].flatMap { URL(string: $0) }.flatMap(Self.xLink)
            let post = body["post"].flatMap { ReplyText.parsePostURL($0) == nil ? nil : URL(string: $0) }
            webView.contextPost = post.map { ($0, body["text"] ?? "") }
            return
        }
        guard message.name == WebViewConfigurations.handlerName,
              let body = message.body as? String else { return }
        // 𝕏 writes to the console constantly. Forwarding those messages would redraw every column
        // each time, so they only go to the debug log.
        if body.hasPrefix(#"{"type":"debug""#) {
            #if DEBUG
            print("[WKScriptMessage] \(body)")
            #endif
            return
        }
        // Straight there: the binding keeps only the last message of the columns.
        if let photo = AccountPhotos.message(body) {
            AccountPhotos.shared.receive(name: photo.name, source: photo.source)
            return
        }
        if let post = ReplyLaterPost.parse(body) {
            // Only from 𝕏's own pages.
            if message.frameInfo.isMainFrame, message.frameInfo.request.url.flatMap(Self.xLink) != nil {
                (message.webView as? DeckWebView)?.onAddReply?(post.url, post.text)
            }
            return
        }
        owner.messageFromWebView = body
    }
}
