import SwiftUI
import WebKit
import AppKit

/// A web view that says when it gets the keyboard, so the deck knows which column is active, and
/// lets the menu bar see shortcuts before the page does.
final class DeckWebView: WKWebView {
    var onBecomeFirstResponder: (() -> Void)?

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
}

struct WebView: NSViewRepresentable {
    typealias NSViewType = DeckWebView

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

    func makeNSView(context: Context) -> DeckWebView {
        let configuration = makeConfiguration?() ?? WKWebViewConfiguration()
        configuration.userContentController.add(context.coordinator, name: WebViewConfigurations.handlerName)
        let webView = DeckWebView(frame: .zero, configuration: configuration)
        // Pretend Safari because 𝕏 bans the user agent of WebView
        webView.customUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Safari/605.1.15"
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
        context.coordinator.load(url, in: webView)
        return webView
    }

    func updateNSView(_ webView: DeckWebView, context: Context) {
        // First, so a reload in this same update already gets the new theme's scripts.
        if themeScript != context.coordinator.lastThemeScript, let themeScript {
            context.coordinator.lastThemeScript = themeScript
            webView.evaluateJavaScript(themeScript)
            replaceUserScripts(of: webView)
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
        webView.configuration.userContentController.removeScriptMessageHandler(
            forName: WebViewConfigurations.handlerName)
        webView.stopLoading()
    }

    func makeCoordinator() -> Coordinator {
        return Coordinator(owner: self)
    }
}

/// Something done to a column's page from outside it: its Back button, "Back to …" or Reload
/// Column (`start`), ⌘1…⌘9 (`focus`), a click on its title bar (`scrollToTop`), or asking the page
/// whether an auto refresh can go ahead (`checkIdle`).
struct ColumnNavigation: Equatable {
    enum Action: Equatable { case back, start, focus, scrollToTop(smooth: Bool), checkIdle }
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
        self.lastNavigationToken = owner.navigationRequest?.token ?? 0
        super.init()
    }

    func load(_ url: URL, in webView: WKWebView) {
        startNavigation = webView.load(URLRequest(url: url))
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
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        guard Self.isLoadFailure(error) else { return }
        reportError(error.localizedDescription)
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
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
        owner.messageFromWebView = body
    }
}
