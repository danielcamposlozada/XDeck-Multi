import AppKit
import Foundation
import WebKit

struct ReplySaveError: Error {}

/// The Replies sheet's model: replies.json, the secrets, the searches, publishing the user's own posts
/// and 𝕏's windows. (The Windows and Linux edition: desktop/src/main/reply-tray.ts.)
@MainActor
final class ReplyTray: ObservableObject {
    struct Message: Equatable {
        let text: String
        var isError = false
        var canUndo = false
    }

    @Published var store = ReplyStore()
    @Published var secrets = ReplySecrets()
    @Published private(set) var message: Message?
    @Published private(set) var isSearching = false
    /// The post being sent; one at a time.
    @Published private(set) var publishingID: String?
    /// Opened in 𝕏's window since the app started: their cards ask whether they were posted.
    @Published private(set) var openedIDs: Set<String> = []
    /// replies.json couldn't be read: nothing works until it's fixed.
    @Published private(set) var isBroken = false

    private static let fileURL = AppConfig.configDirectoryUrl.appending(path: "replies.json")
    private let window = XWindow()
    /// The last card taken off the list, for Undo.
    private var lastFinished: String?
    private var attaching: Task<Void, Never>?
    private var hasLoadedSecrets = false

    init() {
        do {
            let path = Self.fileURL.path(percentEncoded: false)
            let data = FileManager.default.fileExists(atPath: path) ? try Data(contentsOf: Self.fileURL) : nil
            store = try ReplyStore.parse(data)
            ReplyMedia.clean(keeping: Set(
                store.threads.flatMap { $0.files ?? [] } + store.posts.flatMap { $0.files ?? [] }))
        } catch {
            isBroken = true
            let reason = (error as? ReplyStoreError)?.errorDescription ?? "replies.json couldn’t be read."
            message = Message(
                text: "\(reason) Fix it or delete it, then restart. It also keeps what the searches cost.",
                isError: true)
        }
    }

    /// When the sheet first opens rather than at launch, since macOS can ask before it lets the app read
    /// the Keychain.
    func loadSecrets() {
        guard !hasLoadedSecrets else { return }
        hasLoadedSecrets = true
        secrets = ReplySecrets.load()
    }

    /// Throws when it can't write: nothing that costs money must run if its cost can't be recorded.
    func save() throws {
        guard !isBroken else { throw ReplySaveError() }
        do {
            try store.serialized().write(to: Self.fileURL, options: .atomic)
        } catch {
            throw ReplySaveError()
        }
    }

    private func saveQuietly() {
        guard !isBroken else { return }
        do {
            try save()
        } catch {
            message = Message(text: "Couldn’t save replies.json. Changes will be lost when the app quits.", isError: true)
        }
    }

    /// How many chosen replies and posts wait, for the toolbar's Replies button.
    var count: Int { isBroken ? 0 : store.chosenThreads(now: Date()).count + store.waitingPosts.count }

    var canSearch: Bool {
        !isBroken && !isSearching && secrets.bearerToken != nil
            && store.remainingMicros(now: Date()) >= ReplyLimits.postsPerSearch * ReplyLimits.postReadMicros
    }

    // MARK: Searching

    func find() {
        guard canSearch, !store.searches.isEmpty, let token = secrets.bearerToken else { return }
        isSearching = true
        message = nil
        Task {
            do {
                let result = try await findThreads(token: token)
                let found = result.found == 1 ? "1 new thread" : "\(result.found) new threads"
                let capped = result.isCapped
                    ? " The \(ReplyText.dollars(store.capMicros)) limit stopped the search." : ""
                message = Message(
                    text: result.error ?? "\(found) to choose from.\(capped)", isError: result.error != nil)
            } catch {
                message = Message(text: "Couldn’t save replies.json, so the search didn’t run.", isError: true)
            }
            isSearching = false
        }
    }

    var canCopy: Bool {
        !isBroken && !(store.unansweredThreads.isEmpty && store.foundThreads(now: Date()).isEmpty)
    }

    func copyForClaude() {
        guard !isBroken, let text = store.exportThreads(now: Date()) else { return }
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(text, forType: .string)
        message = Message(text: "Copied. Paste it to Claude, then copy the answer and press Paste Replies.")
        saveQuietly()
    }

    func pasteReplies() {
        guard !isBroken else { return }
        let text = NSPasteboard.general.string(forType: .string) ?? ""
        if let result = store.importBatch(text, now: Date()) {
            message = Message(text: result.summary)
            saveQuietly()
        } else {
            message = Message(
                text: "The clipboard has no replies. Copy Claude’s whole code block and try again.", isError: true)
        }
    }

    func saveSettings(searches: String, minReplies: Int, maxAgeHours: Int, criteria: String) {
        store.searches = ReplyText.searches(searches.components(separatedBy: .newlines))
        store.minReplies = ReplyText.minReplies(minReplies)
        store.maxAgeHours = ReplyText.maxAge(maxAgeHours)
        store.criteria = ReplyText.clean(criteria, ReplyLimits.maxCriteria)
        saveQuietly()
    }

    func setCap(_ dollars: Double) {
        guard !isBroken, let cap = ReplyText.cap(dollars), cap != store.capDollars else { return }
        store.capDollars = cap
        saveQuietly()
    }

    func setAccount(_ key: String) {
        store.account = key
        saveQuietly()
    }

    // MARK: Secrets

    func setBearerToken(_ token: String?) {
        let token = token?.trimmingCharacters(in: .whitespacesAndNewlines)
        if let token, token.isEmpty || token.contains(where: \.isWhitespace) { return }
        secrets.bearerToken = token
        saveSecrets(done: token == nil ? "Key removed." : "Key saved in the Keychain.")
    }

    private func saveSecrets(done: String) {
        message = secrets.save()
            ? Message(text: done)
            : Message(text: "The Keychain didn’t take it, so it lasts until the app quits.", isError: true)
    }

    /// 𝕏's page where the user allows this app to publish as the chosen account.
    func connect(clientID: String, accountKey: String) {
        let clientID = ReplyText.clientID(clientID)
        guard !isBroken, !clientID.isEmpty else {
            message = Message(text: "That isn’t a Client ID. Copy it from 𝕏’s developer console.", isError: true)
            return
        }
        store.clientId = clientID
        saveQuietly()
        let authorization = XAuthorization(clientID: clientID)
        window.open(authorization.url, accountKey: accountKey, title: "Connect Account") { [weak self] callback in
            guard let self else { return }
            Task {
                do {
                    let tokens = try await self.finishAuthorization(authorization, clientID: clientID, callback: callback)
                    self.secrets.accounts[accountKey] = tokens
                    self.saveSecrets(done: "Connected as @\(tokens.handle).")
                } catch {
                    let reason = (error as? XApiError)?.errorDescription
                    self.message = Message(text: reason ?? "The account wasn’t connected. Try again.", isError: true)
                }
            }
        }
    }

    func disconnect(accountKey: String) {
        secrets.accounts[accountKey] = nil
        saveSecrets(done: "Disconnected here. To end the permission itself, see Connected apps in 𝕏’s settings.")
    }

    // MARK: Threads and posts

    /// Adds a thread by its address, or a post of the user's own when there's none. Returns what's
    /// wrong, or nil.
    func add(url: String, text: String) -> String? {
        guard !isBroken else { return "replies.json couldn’t be read." }
        let url = url.trimmingCharacters(in: .whitespacesAndNewlines)
        let isEmptyText = text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        if url.isEmpty, isEmptyText { return "Paste a link, write a post, or both." }
        if url.isEmpty {
            guard store.addPost(text, now: Date()) else { return "That post is already waiting." }
        } else if !store.addThread(url: url, reply: text, now: Date()) {
            return "That isn’t a link to a post on 𝕏. Open the thread and copy its address."
        }
        message = nil
        saveQuietly()
        return nil
    }

    func editReply(_ id: String, _ text: String) {
        let text = String(text.prefix(ReplyLimits.maxReply))
        // An empty reply would take the card away while it's being rewritten.
        guard let index = store.threads.firstIndex(where: { $0.id == id }), store.threads[index].reply != text,
              store.threads[index].isManual == true
                  || !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        store.threads[index].reply = text
        store.threads[index].isEdited = true
        saveQuietly()
    }

    func openReply(_ id: String, accountKey: String) {
        guard let thread = store.threads.first(where: { $0.id == id }) else { return }
        openedIDs.insert(id)
        openComposer(thread.replyIntentURL, files: thread.files ?? [], accountKey: accountKey, title: "Reply")
    }

    /// 𝕏's window with the text in it, and then the files. The user posts it there.
    private func openComposer(_ url: URL, files: [String], accountKey: String, title: String) {
        attaching?.cancel()
        let webView = window.open(url, accountKey: accountKey, title: title)
        message = nil
        guard !files.isEmpty else { return }
        message = Message(text: "Adding the files in 𝕏’s window…")
        attaching = Task { [weak self] in
            let isAttached = await ReplyAttacher.attach(files, to: webView)
            guard !Task.isCancelled else { return }
            self?.message = isAttached ? nil : Message(
                text: "𝕏’s window didn’t take the files. Add them there with its picture button.", isError: true)
        }
    }

    // MARK: Files

    /// Adds pictures or videos to a thread's reply or to a post of the user's own.
    func addFiles(_ urls: [URL], to id: String) {
        guard !isBroken, publishingID != id else { return }
        var problem: String?
        for url in urls {
            guard files(of: id).count < ReplyFiles.maxPerPost else {
                problem = "𝕏 takes up to \(ReplyFiles.maxPerPost) files in a post."
                break
            }
            switch ReplyMedia.add(url) {
            case .success(let name): setFiles(files(of: id) + [name], of: id)
            case .failure(let error): problem = error.errorDescription
            }
        }
        message = problem.map { Message(text: $0, isError: true) }
        saveQuietly()
    }

    func removeFile(_ name: String, from id: String) {
        guard publishingID != id else { return }
        setFiles(files(of: id).filter { $0 != name }, of: id)
        ReplyMedia.remove(name)
        saveQuietly()
    }

    private func files(of id: String) -> [String] {
        store.threads.first { $0.id == id }?.files ?? store.posts.first { $0.id == id }?.files ?? []
    }

    private func setFiles(_ files: [String], of id: String) {
        if let index = store.threads.firstIndex(where: { $0.id == id }) {
            store.threads[index].files = files
        } else if let index = store.posts.firstIndex(where: { $0.id == id }) {
            store.posts[index].files = files
        }
    }

    // MARK: Finished

    private func reportFinished(_ id: String) {
        openedIDs.remove(id)
        lastFinished = id
        message = Message(text: "Moved to Finished. Nothing changed on 𝕏.", canUndo: true)
    }

    func undoFinish() {
        if let lastFinished { putBack(lastFinished) }
    }

    func putBack(_ id: String) {
        lastFinished = nil
        store.putBack(id)
        message = nil
        saveQuietly()
    }

    func openThread(_ id: String, accountKey: String) {
        guard let thread = store.threads.first(where: { $0.id == id }) else { return }
        window.open(thread.url, accountKey: accountKey, title: "Thread")
    }

    func finishThread(_ id: String, status: ReplyThread.Status, isAutomated: Bool = false) {
        guard let index = store.threads.firstIndex(where: { $0.id == id }) else { return }
        reportFinished(id)
        store.threads[index].status = status
        if isAutomated { store.hideAutomated(store.threads[index].handle) }
        saveQuietly()
    }

    func editPost(_ id: String, _ text: String) {
        let text = String(text.prefix(ReplyLimits.maxReply))
        guard publishingID != id, let index = store.posts.firstIndex(where: { $0.id == id }),
              store.posts[index].status == .open, store.posts[index].text != text,
              !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return }
        store.posts[index].text = text
        saveQuietly()
    }

    func openPost(_ id: String, accountKey: String) {
        guard let post = store.posts.first(where: { $0.id == id }) else { return }
        openedIDs.insert(id)
        openComposer(post.intentURL, files: post.files ?? [], accountKey: accountKey, title: "Post")
    }

    func finishPost(_ id: String, status: OwnPost.Status) {
        guard publishingID != id, let index = store.posts.firstIndex(where: { $0.id == id }) else { return }
        reportFinished(id)
        store.posts[index].status = status
        saveQuietly()
    }

    /// One confirmed press of Publish, for one post, at the price the button showed.
    func publishPost(_ id: String, accountKey: String, shownMicros: Int) {
        guard !isBroken, publishingID == nil, let post = store.posts.first(where: { $0.id == id }),
              let handle = secrets.accounts[accountKey]?.handle else { return }
        guard post.costMicros == shownMicros else {
            message = Message(text: "This post now costs \(ReplyText.price(post.costMicros)). Press Publish again.")
            return
        }
        publishingID = id
        message = nil
        Task {
            do {
                try await publish(postID: id, accountKey: accountKey)
                message = Message(text: "Published as @\(handle).")
            } catch {
                let reason = (error as? XApiError)?.errorDescription
                message = Message(
                    text: reason ?? "It wasn’t published: replies.json couldn’t be saved or 𝕏 couldn’t be reached.",
                    isError: true)
            }
            publishingID = nil
        }
    }
}

/// 𝕏's own page in a window of its own, signed in as an account of the deck. The app does one thing in
/// it: puts the files of the reply in the post being written (`ReplyAttacher`).
@MainActor
final class XWindow: NSObject, WKNavigationDelegate, WKUIDelegate, NSWindowDelegate {
    private var window: NSWindow?
    private var onCallback: (@MainActor (URL) -> Void)?

    /// With `onCallback`, the window closes when 𝕏 sends it to the callback address.
    @discardableResult
    func open(
        _ url: URL, accountKey: String, title: String, onCallback: (@MainActor (URL) -> Void)? = nil
    ) -> WKWebView {
        window?.close()
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = AccountSessions.dataStore(for: accountKey)
        let webView = WKWebView(frame: NSRect(x: 0, y: 0, width: 640, height: 760), configuration: configuration)
        webView.customUserAgent = WebView.safariUserAgent
        webView.navigationDelegate = self
        webView.uiDelegate = self
        let window = NSWindow(
            contentRect: webView.frame, styleMask: [.titled, .closable, .resizable, .miniaturizable],
            backing: .buffered, defer: false)
        window.title = title
        window.isReleasedWhenClosed = false
        window.contentView = webView
        window.delegate = self
        window.center()
        self.window = window
        self.onCallback = onCallback
        webView.load(URLRequest(url: url))
        window.makeKeyAndOrderFront(nil)
        return webView
    }

    func windowWillClose(_ notification: Notification) {
        guard notification.object as? NSWindow === window else { return }
        window = nil
        onCallback = nil
    }

    func webView(
        _ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url, navigationAction.targetFrame?.isMainFrame != false else {
            decisionHandler(.allow)
            return
        }
        if XAuthorization.isCallback(url), let report = onCallback {
            decisionHandler(.cancel)
            window?.close()
            report(url)
            return
        }
        if Coordinator.xLink(url) != nil || url.scheme == "about" {
            decisionHandler(.allow)
            return
        }
        decisionHandler(.cancel)
        if url.scheme == "https" || url.scheme == "http" { NSWorkspace.shared.open(url) }
    }

    /// Links that ask for a new window open in the browser.
    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url, url.scheme == "https" { NSWorkspace.shared.open(url) }
        return nil
    }

    /// The clip or picture the user attaches to a reply.
    func webView(
        _ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping @MainActor ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        completionHandler(panel.runModal() == .OK ? panel.urls : nil)
    }
}
